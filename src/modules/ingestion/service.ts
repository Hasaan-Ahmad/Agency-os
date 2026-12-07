// Import pipeline (IMPORT-001..009, Architecture §17). Upload → detect structure →
// mapping → validate and preview → commit (one transaction) → history → revert.
// MVP note: parsing and validation run inside the request (files ≤ UPLOAD_MAX_BYTES,
// ≤ 50,000 rows) instead of worker jobs; see Architecture §0.
import { z } from "zod";
import { prisma, type Tx } from "@/platform/db";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit, recordOutbox } from "@/platform/audit";
import { getConfig } from "@/platform/config";
import { getFile, putFile, sha256 } from "@/platform/storage";
import { ConflictError, DomainRuleError, NotFoundError, ValidationError } from "@/platform/errors";
import { parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";
import { toDbDate } from "@/shared/dates";
import { Decimal } from "@/shared/money";
import { ADAPTER_VERSION, mappingSchema, naturalKey, normalizeRows, proposeMapping, type Mapping, type NormalizedObservation } from "./domain/adapters";
import { FileFormatError, headerSignature, parseTable } from "./domain/parse";

type Structure = { encoding: string; delimiter: string; headerRow: number; headers: string[]; sample: string[][]; rowCount: number };

async function loadBatch(tx: Tx | typeof prisma, ctx: WorkspaceContext, id: string) {
  const batch = await tx.importBatch.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    include: { dataset: { include: { marketingAccount: true } }, file: true },
  });
  if (!batch) throw new NotFoundError("Import not found.");
  return batch;
}

/** Step 1–3: store the file, detect structure, propose a mapping. */
export async function startImport(ctx: WorkspaceContext, file: { name: string; bytes: Uint8Array }, datasetId: string) {
  authorize(ctx, "imports.run");
  parseInput(uuid, datasetId);
  const limit = getConfig().UPLOAD_MAX_BYTES;
  if (file.bytes.byteLength === 0) throw new ValidationError("The file is empty.", { file: "Choose a file" });
  if (file.bytes.byteLength > limit) throw new ValidationError(`The file is larger than ${Math.round(limit / 1048576)} MB.`, { file: "Too large" });
  if (!/\.(csv|tsv|txt)$/i.test(file.name)) {
    throw new ValidationError("Upload a .csv or .tsv file. Excel files: use File → Save as → CSV.", { file: "Unsupported file type" });
  }
  const dataset = await prisma.dataset.findFirst({ where: { id: datasetId, workspaceId: ctx.workspaceId }, include: { marketingAccount: true } });
  if (!dataset) throw new NotFoundError("Dataset not found.");

  let table;
  try {
    table = parseTable(file.bytes);
  } catch (error) {
    if (error instanceof FileFormatError) throw new ValidationError(error.message, { file: error.message });
    throw error;
  }
  const digest = sha256(file.bytes);
  const previous = await prisma.importBatch.findFirst({
    where: { workspaceId: ctx.workspaceId, datasetId, fileSha256: digest, status: { in: ["COMPLETED", "IN_REVIEW"] } },
    select: { id: true, createdAt: true },
  });
  const template = await prisma.mappingTemplate.findFirst({
    where: { workspaceId: ctx.workspaceId, headerSignature: headerSignature(table.headers) },
    orderBy: { createdAt: "desc" },
  });
  const mapping: Mapping = template ? mappingSchema.parse(template.mapping) : proposeMapping(table.headers);
  const stored = await putFile(ctx.workspaceId, "import_source", file.bytes);
  const structure: Structure = {
    encoding: table.encoding,
    delimiter: table.delimiter,
    headerRow: table.headerRow,
    headers: table.headers,
    sample: table.rows.slice(0, 5).map((r) => r.map((c) => c.slice(0, 200))),
    rowCount: table.rows.length,
  };
  return prisma.$transaction(async (tx) => {
    await tx.fileObject.create({
      data: {
        id: stored.fileId,
        workspaceId: ctx.workspaceId,
        storageKey: stored.key,
        originalName: file.name.slice(0, 200),
        detectedMime: "text/csv",
        sizeBytes: file.bytes.byteLength,
        sha256: digest,
        purpose: "IMPORT_SOURCE",
        uploadedById: ctx.userId,
        deleteAfter: new Date(Date.now() + 90 * 86_400_000),
      },
    });
    const batch = await tx.importBatch.create({
      data: {
        workspaceId: ctx.workspaceId,
        datasetId,
        fileId: stored.fileId,
        fileName: file.name.slice(0, 200),
        fileSha256: digest,
        adapterId: mapping.adapterId,
        adapterVersion: ADAPTER_VERSION,
        structure: structure as unknown as Prisma.InputJsonValue,
        mapping: mapping as unknown as Prisma.InputJsonValue,
        rowsTotal: table.rows.length,
        createdById: ctx.userId,
        preview: { duplicateOfBatchId: previous?.id ?? null, templateName: template?.name ?? null },
      },
    });
    return batch;
  });
}

async function readRows(batch: Awaited<ReturnType<typeof loadBatch>>) {
  if (!batch.file) throw new DomainRuleError("SOURCE_GONE", "The source file is no longer available. Upload it again.");
  const structure = batch.structure as unknown as Structure;
  return parseTable(await getFile(batch.file.storageKey), { headerRow: structure.headerRow });
}

type CurrentObs = { id: string; value: string; key: string; origin: string };

/** Current observations of the dataset keyed by natural key (for conflict detection). */
async function currentByKey(tx: Tx | typeof prisma, datasetId: string, contentIds: Map<string, string>) {
  const keyOfContent = new Map([...contentIds.entries()].map(([k, v]) => [v, k]));
  const rows = await tx.metricObservation.findMany({
    where: { datasetId, supersededAt: null },
    select: {
      id: true,
      metricKey: true,
      periodStart: true,
      periodEnd: true,
      contentItemId: true,
      trafficSourceKey: true,
      sourceLabel: true,
      geoCountry: true,
      geoRegion: true,
      geoCity: true,
      value: true,
      origin: true,
    },
  });
  const map = new Map<string, CurrentObs>();
  for (const r of rows) {
    const key = naturalKey({
      metricKey: r.metricKey,
      periodStart: r.periodStart.toISOString().slice(0, 10),
      periodEnd: r.periodEnd.toISOString().slice(0, 10),
      contentExternalKey: r.contentItemId ? (keyOfContent.get(r.contentItemId) ?? `id:${r.contentItemId}`) : null,
      trafficSourceKey: r.trafficSourceKey,
      sourceLabel: r.sourceLabel,
      geoCountry: r.geoCountry,
      geoRegion: r.geoRegion,
      geoCity: r.geoCity,
    });
    map.set(key, { id: r.id, value: new Decimal(r.value.toString()).toString(), key, origin: r.origin });
  }
  return map;
}

function classify(observations: NormalizedObservation[], current: Map<string, CurrentObs>) {
  let fresh = 0;
  let unchanged = 0;
  let conflicting = 0;
  const conflicts: { metricKey: string; period: string; existing: string; incoming: string; origin: string }[] = [];
  for (const o of observations) {
    const existing = current.get(naturalKey(o));
    if (!existing) fresh++;
    else if (new Decimal(existing.value).equals(o.value)) unchanged++;
    else {
      conflicting++;
      if (conflicts.length < 10) {
        conflicts.push({ metricKey: o.metricKey, period: `${o.periodStart}–${o.periodEnd}`, existing: existing.value, incoming: o.value, origin: existing.origin });
      }
    }
  }
  return { fresh, unchanged, conflicting, conflicts };
}

/** Step 4–7: save the mapping, validate every row, classify conflicts, build the preview. */
export async function saveMappingAndValidate(ctx: WorkspaceContext, batchId: string, rawMapping: unknown, opts: { saveTemplateAs?: string } = {}) {
  authorize(ctx, "imports.run");
  const mapping = parseInput(mappingSchema, rawMapping);
  const batch = await loadBatch(prisma, ctx, batchId);
  if (!["NEEDS_MAPPING", "IN_REVIEW"].includes(batch.status)) throw new DomainRuleError("NOT_EDITABLE", "This import can no longer be changed.");
  const table = await readRows(batch);
  const account = batch.dataset!.marketingAccount;
  const result = normalizeRows(table.headers, table.rows, mapping, { accountUrl: account.handleOrUrl });

  if (result.setupErrors.length > 0) {
    await prisma.importBatch.update({
      where: { id: batch.id },
      data: { mapping: mapping as unknown as Prisma.InputJsonValue, status: "NEEDS_MAPPING", error: result.setupErrors.join(" ") },
    });
    throw new ValidationError(result.setupErrors.join(" "));
  }

  const contents = await prisma.contentItem.findMany({
    where: { marketingAccountId: account.id, externalKey: { in: result.contentItems.map((c) => c.externalKey) } },
    select: { id: true, externalKey: true },
  });
  const current = await currentByKey(prisma, batch.datasetId!, new Map(contents.map((c) => [c.externalKey, c.id])));
  const summary = classify(result.observations, current);
  const counts = { ACCEPTED: 0, REJECTED: 0, SKIPPED: 0 };
  for (const r of result.rows) counts[r.status]++;
  const perMetric: Record<string, number> = {};
  for (const o of result.observations) perMetric[o.metricKey] = (perMetric[o.metricKey] ?? 0) + 1;
  const dates = result.observations.flatMap((o) => [o.periodStart, o.periodEnd]).sort();
  const previous = (batch.preview as { duplicateOfBatchId?: string | null } | null)?.duplicateOfBatchId ?? null;

  await prisma.$transaction(async (tx) => {
    await tx.importRow.deleteMany({ where: { batchId: batch.id } });
    const raw = table.rows;
    for (let i = 0; i < result.rows.length; i += 1000) {
      await tx.importRow.createMany({
        data: result.rows.slice(i, i + 1000).map((r) => ({
          workspaceId: ctx.workspaceId,
          batchId: batch.id,
          rowNumber: r.rowNumber,
          raw: Object.fromEntries(table.headers.map((h, c) => [h, (raw[r.rowNumber - 1]?.[c] ?? "").slice(0, 500)])),
          status: r.status,
          reason: r.reason,
          errors: r.errors.length ? r.errors : undefined,
        })),
      });
    }
    await tx.importBatch.update({
      where: { id: batch.id },
      data: {
        mapping: mapping as unknown as Prisma.InputJsonValue,
        adapterId: mapping.adapterId,
        status: "IN_REVIEW",
        error: null,
        rowsAccepted: counts.ACCEPTED,
        rowsRejected: counts.REJECTED,
        rowsSkipped: counts.SKIPPED,
        obsNew: summary.fresh,
        obsUnchanged: summary.unchanged,
        obsConflicting: summary.conflicting,
        obsInFileDuplicate: result.inFileDuplicateKeys,
        preview: {
          duplicateOfBatchId: previous,
          perMetric,
          firstDate: dates[0] ?? null,
          lastDate: dates.at(-1) ?? null,
          conflicts: summary.conflicts,
          contentItems: result.contentItems.length,
          dateFormat: result.dateFormat,
          blockedByDuplicates: result.inFileDuplicateKeys > 0 && mapping.inFileDuplicates === "block",
        },
        version: { increment: 1 },
      },
    });
    if (opts.saveTemplateAs?.trim()) {
      const name = requiredText(80, "Template name").parse(opts.saveTemplateAs);
      await tx.mappingTemplate.upsert({
        where: { workspaceId_name: { workspaceId: ctx.workspaceId, name } },
        create: {
          workspaceId: ctx.workspaceId,
          name,
          adapterId: mapping.adapterId,
          headerSignature: headerSignature(table.headers),
          mapping: mapping as unknown as Prisma.InputJsonValue,
          createdById: ctx.userId,
        },
        update: { mapping: mapping as unknown as Prisma.InputJsonValue, headerSignature: headerSignature(table.headers), adapterId: mapping.adapterId },
      });
    }
  });
}

export const commitInput = z.object({ conflictPolicy: z.enum(["SUPERSEDE", "KEEP_EXISTING"]).default("SUPERSEDE"), expectedVersion: z.number().int() });

/**
 * Step 9: commit in one transaction (conditional IN_REVIEW → COMPLETED). Upserts
 * content items, inserts observations, supersedes per policy, writes provenance
 * (INV-13) and an audit row. Re-running on a completed batch is a no-op.
 */
export async function commitImport(ctx: WorkspaceContext, batchId: string, raw: z.input<typeof commitInput>) {
  authorize(ctx, "imports.run");
  const input = parseInput(commitInput, raw);
  const batch = await loadBatch(prisma, ctx, batchId);
  if (batch.status === "COMPLETED") return { committed: batch.obsCommitted };
  if (batch.status !== "IN_REVIEW") throw new DomainRuleError("NOT_READY", "Finish the mapping and review before importing.");
  const mapping = mappingSchema.parse(batch.mapping);
  const table = await readRows(batch);
  const account = batch.dataset!.marketingAccount;
  const result = normalizeRows(table.headers, table.rows, mapping, { accountUrl: account.handleOrUrl });
  if (result.inFileDuplicateKeys > 0 && mapping.inFileDuplicates === "block") {
    throw new DomainRuleError("CONFLICT_IN_FILE", "Some rows in the file give different values for the same thing. Choose how to resolve them first.");
  }

  return prisma.$transaction(
    async (tx) => {
      const claimed = await tx.importBatch.updateMany({
        where: { id: batch.id, workspaceId: ctx.workspaceId, status: "IN_REVIEW", version: input.expectedVersion },
        data: { status: "COMPLETED", conflictPolicy: input.conflictPolicy, committedAt: new Date(), version: { increment: 1 } },
      });
      if (claimed.count === 0) throw new ConflictError("STALE", "This import changed or was already processed. Reload the page.");

      // Content items: upsert by (account, externalKey); never merged across accounts.
      const contentIds = new Map<string, string>();
      for (const c of result.contentItems) {
        const item = await tx.contentItem.upsert({
          where: { marketingAccountId_externalKey: { marketingAccountId: account.id, externalKey: c.externalKey } },
          create: {
            workspaceId: ctx.workspaceId,
            marketingAccountId: account.id,
            externalKey: c.externalKey,
            url: c.url,
            title: c.title,
            contentType: c.contentType,
            publishedAt: c.publishedAt ? toDbDate(c.publishedAt) : null,
            firstSeenBatchId: batch.id,
          },
          update: { title: c.title ?? undefined, url: c.url ?? undefined },
          select: { id: true },
        });
        contentIds.set(c.externalKey, item.id);
      }

      const current = await currentByKey(tx, batch.datasetId!, contentIds);
      const toInsert: Prisma.MetricObservationCreateManyInput[] = [];
      const toSupersede: string[] = [];
      for (const o of result.observations) {
        const existing = current.get(naturalKey(o));
        if (existing) {
          if (new Decimal(existing.value).equals(o.value)) continue; // unchanged: no write
          if (input.conflictPolicy === "KEEP_EXISTING") continue;
          toSupersede.push(existing.id);
        }
        toInsert.push({
          workspaceId: ctx.workspaceId,
          marketingAccountId: account.id,
          datasetId: batch.datasetId!,
          metricKey: o.metricKey,
          contentItemId: o.contentExternalKey ? contentIds.get(o.contentExternalKey)! : null,
          periodStart: toDbDate(o.periodStart),
          periodEnd: toDbDate(o.periodEnd),
          grain: o.grain,
          trafficSourceKey: o.trafficSourceKey,
          sourceLabel: o.sourceLabel,
          geoCountry: o.geoCountry,
          geoRegion: o.geoRegion,
          geoCity: o.geoCity,
          value: o.value,
          currency: o.currency,
          origin: "IMPORT",
          importBatchId: batch.id,
        });
      }
      const now = new Date();
      for (let i = 0; i < toSupersede.length; i += 1000) {
        await tx.metricObservation.updateMany({
          where: { id: { in: toSupersede.slice(i, i + 1000) }, supersededAt: null },
          data: { supersededAt: now, supersededByBatchId: batch.id },
        });
      }
      for (let i = 0; i < toInsert.length; i += 1000) await tx.metricObservation.createMany({ data: toInsert.slice(i, i + 1000) });
      await tx.importBatch.update({ where: { id: batch.id }, data: { obsCommitted: toInsert.length, obsSuperseded: toSupersede.length } });
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "import.committed",
        entityType: "import_batch",
        entityId: batch.id,
        summary: `Imported ${toInsert.length} values from "${batch.fileName}" (${toSupersede.length} replaced)`,
      });
      await recordOutbox(tx, { workspaceId: ctx.workspaceId, type: "import.committed", aggregateType: "import_batch", aggregateId: batch.id, payload: { batchId: batch.id } });
      return { committed: toInsert.length, superseded: toSupersede.length };
    },
    { timeout: 60_000 },
  );
}

/**
 * Revert (IMPORT-009, §17.5): deletes this batch's observations and restores the
 * rows it superseded. Newest first: refused while a later completed batch
 * superseded any of this batch's rows. Manual entries are never removed.
 */
export async function revertImport(ctx: WorkspaceContext, batchId: string) {
  authorize(ctx, "imports.revert");
  return prisma.$transaction(async (tx) => {
    const batch = await loadBatch(tx, ctx, batchId);
    if (batch.status !== "COMPLETED") throw new DomainRuleError("NOT_COMPLETED", "Only completed imports can be reverted.");
    const dependants = await tx.metricObservation.count({ where: { importBatchId: batch.id, supersededAt: { not: null } } });
    if (dependants > 0) {
      throw new DomainRuleError("NEWER_BATCH", "A newer import or manual entry replaced values from this import. Revert that one first.");
    }
    const claimed = await tx.importBatch.updateMany({ where: { id: batch.id, status: "COMPLETED" }, data: { status: "REVERTED", revertedAt: new Date(), version: { increment: 1 } } });
    if (claimed.count === 0) throw new ConflictError("STALE", "This import was already reverted.");
    const removed = await tx.metricObservation.deleteMany({ where: { importBatchId: batch.id } });
    const restored = await tx.metricObservation.updateMany({
      where: { supersededByBatchId: batch.id },
      data: { supersededAt: null, supersededByBatchId: null },
    });
    await tx.contentItem.deleteMany({ where: { firstSeenBatchId: batch.id, observations: { none: {} } } });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "import.reverted",
      entityType: "import_batch",
      entityId: batch.id,
      summary: `Reverted "${batch.fileName}": ${removed.count} removed, ${restored.count} restored`,
    });
    return { removed: removed.count, restored: restored.count };
  });
}

export async function cancelImport(ctx: WorkspaceContext, batchId: string) {
  authorize(ctx, "imports.run");
  const r = await prisma.importBatch.updateMany({
    where: { id: batchId, workspaceId: ctx.workspaceId, status: { in: ["NEEDS_MAPPING", "IN_REVIEW"] } },
    data: { status: "CANCELLED", version: { increment: 1 } },
  });
  if (r.count === 0) throw new NotFoundError("Import not found or already finished.");
}

export async function getImport(ctx: WorkspaceContext, batchId: string) {
  authorize(ctx, "workspace.read");
  const batch = await loadBatch(prisma, ctx, batchId);
  const problemRows = await prisma.importRow.findMany({
    where: { batchId, status: { in: ["REJECTED", "SKIPPED"] } },
    orderBy: { rowNumber: "asc" },
    take: 100,
  });
  return { batch, problemRows, structure: batch.structure as unknown as Structure, mapping: mappingSchema.parse(batch.mapping ?? proposeMapping([])) };
}

export async function listImports(ctx: WorkspaceContext, take = 100) {
  authorize(ctx, "workspace.read");
  return prisma.importBatch.findMany({
    where: { workspaceId: ctx.workspaceId },
    include: { dataset: { include: { marketingAccount: { select: { id: true, name: true } } } } },
    orderBy: { createdAt: "desc" },
    take,
  });
}
