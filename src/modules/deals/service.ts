// Pipelines, deals, board and CRM dashboard metrics
// (PIPELINE-001, DEAL-001..007, DASH-001; INV-02..INV-06).
import { z } from "zod";
import { prisma, type Tx } from "@/platform/db";
import { recordAudit, recordOutbox } from "@/platform/audit";
import { AuthorizationError, ConflictError, DomainRuleError, NotFoundError, ValidationError } from "@/platform/errors";
import { calendarDate, currencyCode, decimalString, optionalText, parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, can, type WorkspaceContext } from "@/modules/workspace/context";
import { assertMember, requireInWorkspace } from "@/modules/crm/service";
import { logSystemActivity } from "@/modules/activities/service";
import { Decimal } from "@/shared/money";
import { toDbDate } from "@/shared/dates";
import { RankError, evenlySpacedRanks, rankBetween } from "./domain/rank";
import { canReopenDeal, transition } from "./domain/lifecycle";

// ─── Pipelines and stages ──────────────────────────────────────────────────

export async function listPipelines(ctx: WorkspaceContext) {
  authorize(ctx, "workspace.read");
  return prisma.pipeline.findMany({
    where: { workspaceId: ctx.workspaceId, archivedAt: null },
    include: { stages: { orderBy: { position: "asc" } } },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });
}

export async function getPipeline(ctx: WorkspaceContext, pipelineId?: string) {
  const pipelines = await listPipelines(ctx);
  const pipeline = pipelineId ? pipelines.find((p) => p.id === pipelineId) : pipelines[0];
  if (!pipeline) throw new NotFoundError("Pipeline not found.");
  return { pipeline, pipelines };
}

/** Open stages first (by position), then Won, then Lost. */
function orderedStages<T extends { kind: string; position: number }>(stages: T[]): T[] {
  const rank = (k: string) => (k === "OPEN" ? 0 : k === "WON" ? 1 : 2);
  return [...stages].sort((a, b) => rank(a.kind) - rank(b.kind) || a.position - b.position);
}

async function lockPipeline(tx: Tx, ctx: WorkspaceContext, pipelineId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM pipeline WHERE id = ${pipelineId}::uuid AND "workspaceId" = ${ctx.workspaceId} FOR UPDATE`;
  if (rows.length === 0) throw new NotFoundError("Pipeline not found.");
}

async function renumber(tx: Tx, pipelineId: string) {
  const stages = orderedStages(await tx.pipelineStage.findMany({ where: { pipelineId } }));
  for (const [i, s] of stages.entries()) if (s.position !== i) await tx.pipelineStage.update({ where: { id: s.id }, data: { position: i } });
}

async function auditPipeline(tx: Tx, ctx: WorkspaceContext, pipelineId: string, summary: string) {
  await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "pipeline.changed", entityType: "pipeline", entityId: pipelineId, summary });
}

const stageInput = z.object({
  name: requiredText(60, "Stage name"),
  probabilityPercent: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : undefined))
    .pipe(z.number().int().min(0).max(100).optional()),
});

export async function updateStage(ctx: WorkspaceContext, stageId: string, raw: z.input<typeof stageInput>) {
  authorize(ctx, "pipelines.configure");
  const input = parseInput(stageInput, raw);
  await prisma.$transaction(async (tx) => {
    const stage = await tx.pipelineStage.findFirst({ where: { id: stageId, workspaceId: ctx.workspaceId } });
    if (!stage) throw new NotFoundError("Stage not found.");
    await tx.pipelineStage.update({ where: { id: stageId }, data: { name: input.name, probabilityPercent: input.probabilityPercent ?? null } });
    await auditPipeline(tx, ctx, stage.pipelineId, `Stage "${stage.name}" updated`);
  });
}

export async function addStage(ctx: WorkspaceContext, pipelineId: string, raw: z.input<typeof stageInput>) {
  authorize(ctx, "pipelines.configure");
  const input = parseInput(stageInput, raw);
  await prisma.$transaction(async (tx) => {
    await lockPipeline(tx, ctx, pipelineId);
    const count = await tx.pipelineStage.count({ where: { pipelineId } });
    if (count >= 20) throw new DomainRuleError("TOO_MANY_STAGES", "A pipeline can have at most 20 stages.");
    const openCount = await tx.pipelineStage.count({ where: { pipelineId, kind: "OPEN" } });
    await tx.pipelineStage.create({
      data: { workspaceId: ctx.workspaceId, pipelineId, name: input.name, probabilityPercent: input.probabilityPercent ?? null, kind: "OPEN", position: openCount },
    });
    await renumber(tx, pipelineId);
    await auditPipeline(tx, ctx, pipelineId, `Stage "${input.name}" added`);
  });
}

/** Moves an open stage one place up or down among open stages. */
export async function moveStage(ctx: WorkspaceContext, stageId: string, direction: "up" | "down") {
  authorize(ctx, "pipelines.configure");
  await prisma.$transaction(async (tx) => {
    const stage = await tx.pipelineStage.findFirst({ where: { id: stageId, workspaceId: ctx.workspaceId } });
    if (!stage) throw new NotFoundError("Stage not found.");
    if (stage.kind !== "OPEN") throw new DomainRuleError("FIXED_STAGE", "Won and Lost always stay at the end.");
    await lockPipeline(tx, ctx, stage.pipelineId);
    const open = orderedStages(await tx.pipelineStage.findMany({ where: { pipelineId: stage.pipelineId, kind: "OPEN" } }));
    const i = open.findIndex((s) => s.id === stageId);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= open.length) return;
    const a = open[i]!;
    const b = open[j]!;
    await tx.pipelineStage.update({ where: { id: a.id }, data: { position: b.position } });
    await tx.pipelineStage.update({ where: { id: b.id }, data: { position: a.position } });
    await renumber(tx, stage.pipelineId);
    await auditPipeline(tx, ctx, stage.pipelineId, `Stage "${a.name}" moved ${direction}`);
  });
}

/** INV-05: only empty open stages, and at least one open stage remains. */
export async function deleteStage(ctx: WorkspaceContext, stageId: string) {
  authorize(ctx, "pipelines.configure");
  await prisma.$transaction(async (tx) => {
    const stage = await tx.pipelineStage.findFirst({ where: { id: stageId, workspaceId: ctx.workspaceId } });
    if (!stage) throw new NotFoundError("Stage not found.");
    if (stage.kind !== "OPEN") throw new DomainRuleError("FIXED_STAGE", "Won and Lost stages cannot be deleted.");
    await lockPipeline(tx, ctx, stage.pipelineId);
    if ((await tx.deal.count({ where: { stageId } })) > 0) {
      throw new DomainRuleError("STAGE_NOT_EMPTY", "Move the deals in this stage (including archived ones) to another stage first.");
    }
    if ((await tx.pipelineStage.count({ where: { pipelineId: stage.pipelineId, kind: "OPEN" } })) <= 1) {
      throw new DomainRuleError("LAST_OPEN_STAGE", "A pipeline needs at least one open stage.");
    }
    await tx.pipelineStage.delete({ where: { id: stageId } });
    await renumber(tx, stage.pipelineId);
    await auditPipeline(tx, ctx, stage.pipelineId, `Stage "${stage.name}" deleted`);
  });
}

export async function renamePipeline(ctx: WorkspaceContext, pipelineId: string, name: string) {
  authorize(ctx, "pipelines.configure");
  const parsed = parseInput(z.object({ name: requiredText(80, "Name") }), { name });
  const r = await prisma.pipeline.updateMany({ where: { id: pipelineId, workspaceId: ctx.workspaceId }, data: { name: parsed.name } });
  if (r.count === 0) throw new NotFoundError("Pipeline not found.");
}

// ─── Deals ─────────────────────────────────────────────────────────────────

const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(uuid.optional());

export const dealInput = z.object({
  title: requiredText(200, "Title"),
  stageId: optionalUuid,
  valueAmount: z
    .string()
    .optional()
    .transform((v) => (v?.trim() ? v : undefined))
    .pipe(decimalString.optional()),
  currency: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(currencyCode.optional()),
  expectedCloseDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(calendarDate.optional()),
  ownerUserId: z
    .string()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  companyId: optionalUuid,
  primaryContactId: optionalUuid,
  clientId: optionalUuid,
  notes: optionalText(10_000),
});
export type DealInput = z.input<typeof dealInput>;

async function validateLinks(tx: Tx, ctx: WorkspaceContext, input: z.output<typeof dealInput>) {
  await requireInWorkspace(tx, ctx, "company", input.companyId);
  await requireInWorkspace(tx, ctx, "contact", input.primaryContactId);
  await requireInWorkspace(tx, ctx, "client", input.clientId);
  await assertMember(tx, ctx, input.ownerUserId);
  if (input.valueAmount && new Decimal(input.valueAmount).isNegative()) {
    throw new ValidationError("Value cannot be negative", { valueAmount: "Must be zero or more" });
  }
}

async function lastRankInStage(tx: Tx, stageId: string): Promise<string | null> {
  const last = await tx.deal.findFirst({ where: { stageId }, orderBy: [{ boardRank: "desc" }, { id: "desc" }], select: { boardRank: true } });
  return last?.boardRank ?? null;
}

export async function createDealInTx(
  tx: Tx,
  ctx: WorkspaceContext,
  input: z.output<typeof dealInput> & { pipelineId?: string; leadId?: string },
  source: "CREATE" | "CONVERSION" = "CREATE",
) {
  await validateLinks(tx, ctx, input);
  const { pipeline } = await getPipeline(ctx, input.pipelineId);
  const stages = orderedStages(pipeline.stages);
  const stage = input.stageId ? stages.find((s) => s.id === input.stageId) : stages.find((s) => s.kind === "OPEN");
  if (!stage) throw new ValidationError("Choose a stage of this pipeline", { stageId: "Invalid stage" });
  if (stage.kind !== "OPEN") throw new ValidationError("New deals start in an open stage", { stageId: "Choose an open stage" });
  const currency = input.currency ?? pipeline.currency;
  const deal = await tx.deal.create({
    data: {
      workspaceId: ctx.workspaceId,
      pipelineId: pipeline.id,
      stageId: stage.id,
      title: input.title,
      valueAmount: input.valueAmount ?? null,
      currency,
      expectedCloseDate: input.expectedCloseDate ? toDbDate(input.expectedCloseDate) : null,
      ownerUserId: input.ownerUserId ?? ctx.userId,
      companyId: input.companyId ?? null,
      primaryContactId: input.primaryContactId ?? null,
      clientId: input.clientId ?? null,
      leadId: input.leadId ?? null,
      notes: input.notes ?? null,
      boardRank: rankBetween(await lastRankInStage(tx, stage.id), null),
      status: "OPEN",
      createdById: ctx.userId,
    },
  });
  await tx.dealStageHistory.create({
    data: {
      workspaceId: ctx.workspaceId,
      dealId: deal.id,
      toStageId: stage.id,
      toStatus: "OPEN",
      valueAmountAtChange: deal.valueAmount,
      currency,
      changedById: ctx.userId,
      source,
    },
  });
  await recordAudit(tx, {
    workspaceId: ctx.workspaceId,
    actor: actorOf(ctx),
    action: "deal.created",
    entityType: "deal",
    entityId: deal.id,
    summary: `Deal "${deal.title}" created in ${stage.name}`,
  });
  return deal;
}

export async function createDeal(ctx: WorkspaceContext, raw: DealInput & { pipelineId?: string }) {
  authorize(ctx, "crm.write");
  const input = parseInput(dealInput, raw);
  return prisma.$transaction((tx) => createDealInTx(tx, ctx, { ...input, pipelineId: raw.pipelineId }));
}

/** Edits fields other than stage (stage changes go through moveDeal). */
export async function updateDeal(ctx: WorkspaceContext, id: string, expectedVersion: number, raw: DealInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(dealInput, raw);
  await prisma.$transaction(async (tx) => {
    await validateLinks(tx, ctx, input);
    const r = await tx.deal.updateMany({
      where: { id, workspaceId: ctx.workspaceId, deletedAt: null, version: expectedVersion },
      data: {
        title: input.title,
        valueAmount: input.valueAmount ?? null,
        ...(input.currency ? { currency: input.currency } : {}),
        expectedCloseDate: input.expectedCloseDate ? toDbDate(input.expectedCloseDate) : null,
        ownerUserId: input.ownerUserId ?? null,
        companyId: input.companyId ?? null,
        primaryContactId: input.primaryContactId ?? null,
        clientId: input.clientId ?? null,
        notes: input.notes ?? null,
        version: { increment: 1 },
      },
    });
    if (r.count === 0) {
      await getDeal(ctx, id);
      throw new ConflictError("STALE", "Someone else changed this deal. Reload and try again.");
    }
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "deal.updated",
      entityType: "deal",
      entityId: id,
      summary: `Deal "${input.title}" updated`,
    });
  });
}

export const moveInput = z.object({
  dealId: uuid,
  toStageId: uuid,
  /** Card directly above the drop position (null = top of the column). */
  previousDealId: uuid.nullish(),
  /** Card directly below the drop position (null = bottom). */
  nextDealId: uuid.nullish(),
  expectedVersion: z.number().int().min(0),
  lostReason: z.string().max(500).nullish(),
  source: z.enum(["BOARD", "FORM", "REOPEN"]).default("BOARD"),
});
export type MoveInput = z.input<typeof moveInput>;

/** Rewrites a column's ranks evenly (concurrent moves produced equal or reversed keys). */
async function rebalanceStage(tx: Tx, stageId: string) {
  const deals = await tx.deal.findMany({ where: { stageId }, orderBy: [{ boardRank: "asc" }, { id: "asc" }], select: { id: true } });
  const ranks = evenlySpacedRanks(deals.length);
  for (const [i, d] of deals.entries()) await tx.deal.update({ where: { id: d.id }, data: { boardRank: ranks[i]! } });
}

async function rankForDrop(tx: Tx, stageId: string, dealId: string, previousId?: string | null, nextId?: string | null): Promise<string> {
  const neighbour = async (id?: string | null) =>
    id && id !== dealId ? ((await tx.deal.findFirst({ where: { id, stageId }, select: { boardRank: true } }))?.boardRank ?? null) : null;
  let prev = await neighbour(previousId);
  let next = await neighbour(nextId);
  if (!previousId && !nextId) prev = await lastRankInStage(tx, stageId);
  try {
    return rankBetween(prev, next);
  } catch (error) {
    if (!(error instanceof RankError)) throw error;
    await rebalanceStage(tx, stageId);
    prev = await neighbour(previousId);
    next = await neighbour(nextId);
    return rankBetween(prev, next);
  }
}

/**
 * Moves a deal to a stage and position (DEAL-002). Server-side: validates the
 * stage belongs to the deal's pipeline, recomputes the rank from neighbours
 * re-read in the transaction, applies the lifecycle (INV-03), writes exactly one
 * history row on stage change (INV-04), and checks the version (optimistic).
 */
export async function moveDeal(ctx: WorkspaceContext, raw: MoveInput) {
  authorize(ctx, "deals.move");
  const input = parseInput(moveInput, raw);
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text FROM deal WHERE id = ${input.dealId}::uuid AND "workspaceId" = ${ctx.workspaceId} AND "deletedAt" IS NULL FOR UPDATE`;
    if (locked.length === 0) throw new NotFoundError("Deal not found.");
    const deal = await tx.deal.findUniqueOrThrow({ where: { id: input.dealId }, include: { stage: true } });
    if (deal.version !== input.expectedVersion) {
      throw new ConflictError("STALE", "This deal was changed by someone else. The board has been refreshed.");
    }
    if (deal.archivedAt) throw new DomainRuleError("ARCHIVED", "Unarchive the deal before moving it.");
    const target = await tx.pipelineStage.findFirst({ where: { id: input.toStageId, pipelineId: deal.pipelineId, workspaceId: ctx.workspaceId } });
    if (!target) throw new NotFoundError("Stage not found in this pipeline.");

    const result = transition(
      { status: deal.status, wonAt: deal.wonAt, lostAt: deal.lostAt, lostReason: deal.lostReason },
      target.kind,
      { lostReason: input.lostReason, now: new Date() },
    );
    if (!result.ok) throw new DomainRuleError(result.code, result.message, { lostReason: result.message });
    if (result.isReopen && !canReopenDeal({ permissions: ctx.permissions, userId: ctx.userId, dealOwnerUserId: deal.ownerUserId })) {
      throw new AuthorizationError("Only admins or the deal's owner can reopen a closed deal.");
    }

    const stageChanged = target.id !== deal.stageId;
    const boardRank = await rankForDrop(tx, target.id, deal.id, input.previousDealId, input.nextDealId);
    const updated = await tx.deal.update({
      where: { id: deal.id },
      data: {
        stageId: target.id,
        boardRank,
        ...result.state,
        ...(stageChanged ? { stageEnteredAt: new Date() } : {}),
        version: { increment: 1 },
      },
    });

    if (stageChanged) {
      await tx.dealStageHistory.create({
        data: {
          workspaceId: ctx.workspaceId,
          dealId: deal.id,
          fromStageId: deal.stageId,
          toStageId: target.id,
          fromStatus: deal.status,
          toStatus: result.state.status,
          valueAmountAtChange: deal.valueAmount,
          currency: deal.currency,
          changedById: ctx.userId,
          source: result.isReopen ? "REOPEN" : input.source === "REOPEN" ? "REOPEN" : input.source,
        },
      });
      const verb = result.state.status === "WON" ? "won" : result.state.status === "LOST" ? "lost" : result.isReopen ? "reopened" : "moved";
      await logSystemActivity(tx, ctx, {
        subject:
          verb === "moved"
            ? `Stage changed: ${deal.stage.name} → ${target.name}`
            : verb === "lost"
              ? `Deal lost (${result.state.lostReason})`
              : verb === "won"
                ? "Deal won"
                : `Deal reopened in ${target.name}`,
        refs: [{ kind: "deal", id: deal.id }],
      });
      if (result.statusChanged) {
        await recordAudit(tx, {
          workspaceId: ctx.workspaceId,
          actor: actorOf(ctx),
          action: `deal.${verb}`,
          entityType: "deal",
          entityId: deal.id,
          summary: `Deal "${deal.title}" ${verb}`,
        });
        await recordOutbox(tx, {
          workspaceId: ctx.workspaceId,
          type: `deal.${verb === "reopened" ? "reopened" : verb}`,
          aggregateType: "deal",
          aggregateId: deal.id,
          payload: { dealId: deal.id, status: result.state.status },
        });
      }
    }
    return { id: updated.id, version: updated.version, status: updated.status, stageId: updated.stageId, boardRank: updated.boardRank };
  });
}

export async function setDealArchived(ctx: WorkspaceContext, id: string, archived: boolean) {
  authorize(ctx, "crm.archive");
  await prisma.$transaction(async (tx) => {
    const r = await tx.deal.updateMany({
      where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
      data: { archivedAt: archived ? new Date() : null, version: { increment: 1 } },
    });
    if (r.count === 0) throw new NotFoundError("Deal not found.");
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: archived ? "deal.archived" : "deal.unarchived",
      entityType: "deal",
      entityId: id,
      summary: archived ? "Deal archived" : "Deal restored from archive",
    });
  });
}

export async function deleteDeal(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "crm.delete");
  await prisma.$transaction(async (tx) => {
    const r = await tx.deal.updateMany({ where: { id, workspaceId: ctx.workspaceId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (r.count === 0) throw new NotFoundError("Deal not found.");
    await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "deal.deleted", entityType: "deal", entityId: id, summary: "Deal deleted (restorable for 30 days)" });
  });
}

export async function getDeal(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const deal = await prisma.deal.findFirst({
    where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
    include: {
      stage: true,
      pipeline: { include: { stages: { orderBy: { position: "asc" } } } },
      company: { select: { id: true, name: true } },
      primaryContact: { select: { id: true, firstName: true, lastName: true, email: true } },
      client: { include: { company: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } } },
      lead: { select: { id: true, fullName: true } },
      history: { orderBy: { changedAt: "desc" } },
    },
  });
  if (!deal) throw new NotFoundError("Deal not found.");
  return { ...deal, stages: orderedStages(deal.pipeline.stages) };
}

export type BoardFilters = { ownerUserId?: string; q?: string };

/** Board columns: up to 200 cards per column; totals are aggregates, not loaded cards (§11.9). */
export async function getBoard(ctx: WorkspaceContext, pipelineId: string | undefined, filters: BoardFilters = {}) {
  authorize(ctx, "workspace.read");
  const { pipeline, pipelines } = await getPipeline(ctx, pipelineId);
  const where = {
    workspaceId: ctx.workspaceId,
    pipelineId: pipeline.id,
    archivedAt: null,
    deletedAt: null,
    ...(filters.ownerUserId ? { ownerUserId: filters.ownerUserId } : {}),
    ...(filters.q?.trim() ? { title: { contains: filters.q.trim(), mode: "insensitive" as const } } : {}),
  };
  const [deals, totals] = await Promise.all([
    prisma.deal.findMany({
      where,
      include: { company: { select: { name: true } }, primaryContact: { select: { firstName: true, lastName: true } } },
      orderBy: [{ boardRank: "asc" }, { id: "asc" }],
      take: 200 * Math.max(1, pipeline.stages.length),
    }),
    prisma.deal.groupBy({ by: ["stageId", "currency"], where, _sum: { valueAmount: true }, _count: { _all: true } }),
  ]);
  const columns = orderedStages(pipeline.stages).map((stage) => {
    const stageTotals = totals.filter((t) => t.stageId === stage.id);
    return {
      stage,
      deals: deals.filter((d) => d.stageId === stage.id).slice(0, 200),
      count: stageTotals.reduce((n, t) => n + t._count._all, 0),
      totals: stageTotals
        .filter((t) => t._sum.valueAmount !== null)
        .map((t) => ({ currency: t.currency, amount: t._sum.valueAmount!.toString() })),
    };
  });
  return { pipeline, pipelines, columns };
}

export async function listDeals(
  ctx: WorkspaceContext,
  opts: { status?: "OPEN" | "WON" | "LOST"; ownerUserId?: string; q?: string; archived?: boolean; pipelineId?: string } = {},
) {
  authorize(ctx, "workspace.read");
  return prisma.deal.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      archivedAt: opts.archived ? { not: null } : null,
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.ownerUserId ? { ownerUserId: opts.ownerUserId } : {}),
      ...(opts.pipelineId ? { pipelineId: opts.pipelineId } : {}),
      ...(opts.q?.trim() ? { title: { contains: opts.q.trim(), mode: "insensitive" } } : {}),
    },
    include: { stage: { select: { name: true, kind: true } }, company: { select: { id: true, name: true } } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 500,
  });
}

// ─── CRM dashboard (DASH-001, §13.3) ───────────────────────────────────────

export type MoneyByCurrency = { currency: string; amount: string }[];

function groupMoney(rows: { currency: string; _sum: { valueAmount: unknown } }[]): MoneyByCurrency {
  return rows
    .filter((r) => r._sum.valueAmount !== null)
    .map((r) => ({ currency: r.currency, amount: new Decimal(String(r._sum.valueAmount)).toString() }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/**
 * Precise definitions (Architecture §13.3):
 *  - Total leads: leads created in the range (any status), with a status split.
 *  - Open deals / pipeline value: open, not archived, as of now; per currency;
 *    deals without a value counted separately. Won and lost are excluded.
 *  - Won deals: wonAt in the range and still won now; per currency.
 */
export async function getCrmMetrics(
  ctx: WorkspaceContext,
  opts: { from: Date; toExclusive: Date; pipelineId?: string; ownerUserId?: string },
) {
  authorize(ctx, "workspace.read");
  const dealBase = {
    workspaceId: ctx.workspaceId,
    archivedAt: null,
    deletedAt: null,
    ...(opts.pipelineId ? { pipelineId: opts.pipelineId } : {}),
    ...(opts.ownerUserId ? { ownerUserId: opts.ownerUserId } : {}),
  };
  const leadBase = {
    workspaceId: ctx.workspaceId,
    deletedAt: null,
    createdAt: { gte: opts.from, lt: opts.toExclusive },
    ...(opts.ownerUserId ? { ownerUserId: opts.ownerUserId } : {}),
  };
  const [leadsByStatus, openCount, openNoValue, pipelineValue, wonCount, wonValue] = await Promise.all([
    prisma.lead.groupBy({ by: ["status"], where: leadBase, _count: { _all: true } }),
    prisma.deal.count({ where: { ...dealBase, status: "OPEN" } }),
    prisma.deal.count({ where: { ...dealBase, status: "OPEN", valueAmount: null } }),
    prisma.deal.groupBy({ by: ["currency"], where: { ...dealBase, status: "OPEN" }, _sum: { valueAmount: true } }),
    prisma.deal.count({ where: { ...dealBase, status: "WON", wonAt: { gte: opts.from, lt: opts.toExclusive } } }),
    prisma.deal.groupBy({ by: ["currency"], where: { ...dealBase, status: "WON", wonAt: { gte: opts.from, lt: opts.toExclusive } }, _sum: { valueAmount: true } }),
  ]);
  const leadCount = (s: string) => leadsByStatus.find((l) => l.status === s)?._count._all ?? 0;
  return {
    leads: {
      total: leadsByStatus.reduce((n, l) => n + l._count._all, 0),
      open: leadCount("NEW") + leadCount("WORKING"),
      converted: leadCount("CONVERTED"),
      disqualified: leadCount("DISQUALIFIED"),
    },
    openDeals: { count: openCount, withoutValue: openNoValue },
    pipelineValue: groupMoney(pipelineValue),
    won: { count: wonCount, value: groupMoney(wonValue) },
  };
}

export function canMoveDeals(ctx: WorkspaceContext) {
  return can(ctx, "deals.move");
}
