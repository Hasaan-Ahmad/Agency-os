// Marketing accounts, datasets, manual entry and analytics queries
// (ANALYTICS-001..008). Aggregation happens in the pure engine (domain/engine.ts).
import { z } from "zod";
import { prisma } from "@/platform/db";
import { recordAudit } from "@/platform/audit";
import { isUniqueViolation } from "@/platform/action";
import { ConflictError, NotFoundError, ValidationError } from "@/platform/errors";
import { calendarDate, currencyCode, optionalText, parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";
import { requireInWorkspace } from "@/modules/crm/service";
import { fromDbDate, todayInTimeZone, toDbDate } from "@/shared/dates";
import { METRICS, METRIC_BY_KEY } from "./domain/catalog";
import {
  audienceLocation,
  compareMetric,
  dailySeries,
  presetRange,
  previousRange,
  topContent,
  trafficSources,
  type GeoLevel,
  type Obs,
  type Range,
} from "./domain/engine";
import { parseNumber } from "@/modules/ingestion/domain/parse";

export const PLATFORMS = ["WEBSITE", "INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "LINKEDIN", "X", "NEWSLETTER", "STORE", "OTHER"] as const;

export const accountInput = z.object({
  name: requiredText(120, "Name"),
  platform: z.enum(PLATFORMS),
  handleOrUrl: optionalText(300),
  clientId: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(uuid.optional()),
  reportingTimezone: optionalText(64),
  currency: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(currencyCode.optional()),
});
export type AccountInput = z.input<typeof accountInput>;

export async function listAccounts(ctx: WorkspaceContext, opts: { clientId?: string; includeArchived?: boolean } = {}) {
  authorize(ctx, "workspace.read");
  return prisma.marketingAccount.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      ...(opts.includeArchived ? {} : { archivedAt: null }),
      ...(opts.clientId ? { clientId: opts.clientId } : {}),
    },
    include: {
      client: { include: { company: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } } },
      datasets: { orderBy: { name: "asc" } },
    },
    orderBy: { name: "asc" },
  });
}

export async function getAccount(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const account = await prisma.marketingAccount.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    include: { datasets: { orderBy: { name: "asc" } }, client: { include: { company: true, contact: true } } },
  });
  if (!account) throw new NotFoundError("Account not found.");
  return account;
}

export async function createAccount(ctx: WorkspaceContext, raw: AccountInput) {
  authorize(ctx, "analytics.accounts.manage");
  const input = parseInput(accountInput, raw);
  return prisma.$transaction(async (tx) => {
    await requireInWorkspace(tx, ctx, "client", input.clientId);
    const account = await tx.marketingAccount.create({
      data: {
        workspaceId: ctx.workspaceId,
        name: input.name,
        platform: input.platform,
        handleOrUrl: input.handleOrUrl ?? null,
        clientId: input.clientId ?? null,
        reportingTimezone: input.reportingTimezone ?? null,
        currency: input.currency ?? null,
      },
    });
    // Every account starts with two datasets: imported reports and manual entries.
    await tx.dataset.createMany({
      data: [
        { workspaceId: ctx.workspaceId, marketingAccountId: account.id, name: "Imported reports", adapterId: "timeseries" },
        { workspaceId: ctx.workspaceId, marketingAccountId: account.id, name: "Manual entries", adapterId: "manual" },
      ],
    });
    await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "marketing_account.created", entityType: "marketing_account", entityId: account.id, summary: `Marketing account "${account.name}" added` });
    return account;
  });
}

export async function updateAccount(ctx: WorkspaceContext, id: string, raw: AccountInput) {
  authorize(ctx, "analytics.accounts.manage");
  const input = parseInput(accountInput, raw);
  await prisma.$transaction(async (tx) => {
    await requireInWorkspace(tx, ctx, "client", input.clientId);
    const r = await tx.marketingAccount.updateMany({
      where: { id, workspaceId: ctx.workspaceId },
      data: {
        name: input.name,
        platform: input.platform,
        handleOrUrl: input.handleOrUrl ?? null,
        clientId: input.clientId ?? null,
        reportingTimezone: input.reportingTimezone ?? null,
        currency: input.currency ?? null,
      },
    });
    if (r.count === 0) throw new NotFoundError("Account not found.");
  });
}

export async function setAccountArchived(ctx: WorkspaceContext, id: string, archived: boolean) {
  authorize(ctx, "analytics.accounts.manage");
  const r = await prisma.marketingAccount.updateMany({ where: { id, workspaceId: ctx.workspaceId }, data: { archivedAt: archived ? new Date() : null } });
  if (r.count === 0) throw new NotFoundError("Account not found.");
}

export async function createDataset(ctx: WorkspaceContext, accountId: string, name: string) {
  authorize(ctx, "analytics.accounts.manage");
  const parsed = parseInput(z.object({ name: requiredText(80, "Dataset name") }), { name });
  await getAccount(ctx, accountId);
  try {
    return await prisma.dataset.create({ data: { workspaceId: ctx.workspaceId, marketingAccountId: accountId, name: parsed.name, adapterId: "timeseries" } });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError("DUPLICATE", "This account already has a dataset with that name.");
    throw error;
  }
}

// ─── Manual entry (ANALYTICS-002) ──────────────────────────────────────────

export const manualInput = z.object({
  datasetId: uuid,
  metricKey: z.string().refine((k) => METRIC_BY_KEY.has(k), { error: "Choose a metric" }),
  periodStart: calendarDate,
  periodEnd: calendarDate,
  value: requiredText(40, "Value"),
});

/** A manual value supersedes the current value for the same key (§17.5); its origin is shown. */
export async function recordManual(ctx: WorkspaceContext, raw: z.input<typeof manualInput>) {
  authorize(ctx, "analytics.manual_entry");
  const input = parseInput(manualInput, raw);
  if (input.periodEnd < input.periodStart) throw new ValidationError("The end date is before the start date", { periodEnd: "Must be on or after the start" });
  const def = METRIC_BY_KEY.get(input.metricKey)!;
  const parsed = parseNumber(input.value, { allowDuration: def.unit === "SECONDS" });
  if (!parsed.ok || (parsed.value.startsWith("-") && def.unit !== "CURRENCY")) {
    throw new ValidationError("Enter a number zero or above", { value: "Invalid number" });
  }
  return prisma.$transaction(async (tx) => {
    const dataset = await tx.dataset.findFirst({ where: { id: input.datasetId, workspaceId: ctx.workspaceId }, include: { marketingAccount: true } });
    if (!dataset) throw new NotFoundError("Dataset not found.");
    if (def.unit === "CURRENCY" && !dataset.marketingAccount.currency) {
      throw new ValidationError("Set the account's currency before entering revenue.", { metricKey: "The account has no currency" });
    }
    const days = Math.round((toDbDate(input.periodEnd).getTime() - toDbDate(input.periodStart).getTime()) / 86_400_000) + 1;
    const grain = days === 1 ? "DAY" : days === 7 ? "WEEK" : input.periodStart.endsWith("-01") && days >= 28 && days <= 31 ? "MONTH" : "PERIOD";
    const where = {
      datasetId: dataset.id,
      metricKey: input.metricKey,
      contentItemId: null,
      periodStart: toDbDate(input.periodStart),
      periodEnd: toDbDate(input.periodEnd),
      trafficSourceKey: null,
      sourceLabel: null,
      geoCountry: null,
      geoRegion: null,
      geoCity: null,
      supersededAt: null,
    };
    await tx.metricObservation.updateMany({ where, data: { supersededAt: new Date() } });
    const obs = await tx.metricObservation.create({
      data: {
        workspaceId: ctx.workspaceId,
        marketingAccountId: dataset.marketingAccountId,
        datasetId: dataset.id,
        metricKey: input.metricKey,
        periodStart: where.periodStart,
        periodEnd: where.periodEnd,
        grain,
        value: parsed.value,
        currency: def.unit === "CURRENCY" ? dataset.marketingAccount.currency : null,
        origin: "MANUAL",
        enteredById: ctx.userId,
      },
    });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "analytics.manual_entry",
      entityType: "metric_observation",
      entityId: obs.id,
      summary: `${def.label} = ${parsed.value} for ${input.periodStart}–${input.periodEnd} entered manually`,
    });
    return obs;
  });
}

// ─── Queries ───────────────────────────────────────────────────────────────

export type RangeKey = "7" | "30" | "90";

async function loadObservations(ctx: WorkspaceContext, accountIds: string[], range: Range): Promise<Obs[]> {
  const rows = await prisma.metricObservation.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      marketingAccountId: { in: accountIds },
      supersededAt: null,
      periodEnd: { gte: toDbDate(range.start) },
      periodStart: { lte: toDbDate(range.end) },
    },
    select: {
      marketingAccountId: true,
      metricKey: true,
      periodStart: true,
      periodEnd: true,
      grain: true,
      contentItemId: true,
      trafficSourceKey: true,
      sourceLabel: true,
      geoCountry: true,
      geoRegion: true,
      geoCity: true,
      value: true,
    },
  });
  return rows.map((r) => ({
    accountId: r.marketingAccountId,
    metricKey: r.metricKey,
    periodStart: fromDbDate(r.periodStart),
    periodEnd: fromDbDate(r.periodEnd),
    grain: r.grain,
    contentItemId: r.contentItemId,
    trafficSourceKey: r.trafficSourceKey,
    sourceLabel: r.sourceLabel,
    geoCountry: r.geoCountry,
    geoRegion: r.geoRegion,
    geoCity: r.geoCity,
    value: r.value.toString(),
  }));
}

/** Everything the analytics overview needs, pre-aggregated (ANALYTICS-003..008). */
export async function getOverview(
  ctx: WorkspaceContext,
  opts: { accountIds?: string[]; clientId?: string; days: 7 | 30 | 90; geoLevel?: GeoLevel; contentMetric?: "views" | "conversions"; now?: Date },
) {
  authorize(ctx, "workspace.read");
  const accounts = await listAccounts(ctx, { clientId: opts.clientId });
  const valid = new Set(accounts.map((a) => a.id));
  // Account ids from the request are validated against this workspace (§12.4).
  const selected = opts.accountIds?.length ? opts.accountIds.filter((id) => valid.has(id)) : accounts.map((a) => a.id);
  const today = todayInTimeZone(ctx.settings.timezone, opts.now ?? new Date());
  const range = presetRange(opts.days, today);
  const previous = previousRange(range);
  const observations = selected.length ? await loadObservations(ctx, selected, { start: previous.start, end: range.end }) : [];

  const cards = ["views", "unique_visitors", "avg_time_on_page_sec", "conversions"].map((metricKey) => ({
    metricKey,
    label: METRIC_BY_KEY.get(metricKey)!.label,
    unit: METRIC_BY_KEY.get(metricKey)!.unit,
    ...compareMetric(observations, metricKey, selected, range),
  }));
  const seriesMetric = observations.some((o) => o.metricKey === "views" && o.grain === "DAY") ? "views" : "sessions";
  const contentMetric = opts.contentMetric ?? "views";
  const contentItems = selected.length
    ? await prisma.contentItem.findMany({ where: { workspaceId: ctx.workspaceId, marketingAccountId: { in: selected } }, take: 2000 })
    : [];
  const top = topContent(observations, contentMetric, selected, range, contentItems.map((c) => c.id));
  const byId = new Map(contentItems.map((c) => [c.id, c]));
  const level = opts.geoLevel ?? "country";
  const geoMetric = observations.some((o) => o.metricKey === "sessions" && o.geoCountry) ? "sessions" : observations.some((o) => o.metricKey === "views" && o.geoCountry) ? "views" : "followers";

  // Data freshness per account: latest date with any total value.
  const latest = await prisma.metricObservation.groupBy({
    by: ["marketingAccountId"],
    where: { workspaceId: ctx.workspaceId, marketingAccountId: { in: selected }, supersededAt: null },
    _max: { periodEnd: true },
  });

  return {
    accounts,
    selected,
    range,
    previous,
    cards,
    series: { metricKey: seriesMetric, points: dailySeries(observations, seriesMetric, selected, range) },
    sources: trafficSources(observations, selected, range),
    topContent: {
      metricKey: contentMetric,
      excludedOverlapping: top.excludedOverlapping,
      rows: top.rows
        .filter((r) => r.value !== null)
        .slice(0, 10)
        .concat(top.rows.filter((r) => r.value === null).slice(0, Math.max(0, 10 - top.rows.filter((r) => r.value !== null).length)))
        .map((r) => ({ ...r, item: byId.get(r.contentItemId)! })),
    },
    location: (() => {
      // Fall back to a level that has data (e.g. a city-only export).
      const first = audienceLocation(observations, geoMetric, selected, range, level);
      if (first.rows.length === 0 && first.available.length > 0 && !first.available.includes(level)) {
        const fallback = first.available[0]!;
        return { metricKey: geoMetric, level: fallback, ...audienceLocation(observations, geoMetric, selected, range, fallback) };
      }
      return { metricKey: geoMetric, level, ...first };
    })(),
    freshness: latest.map((l) => ({ accountId: l.marketingAccountId, latest: l._max.periodEnd ? fromDbDate(l._max.periodEnd) : null })),
    metrics: METRICS,
  };
}

/** Recent current observations for an account (for the account page). */
export async function listObservations(ctx: WorkspaceContext, accountId: string, take = 100) {
  authorize(ctx, "workspace.read");
  return prisma.metricObservation.findMany({
    where: { workspaceId: ctx.workspaceId, marketingAccountId: accountId, supersededAt: null },
    include: { dataset: { select: { name: true } }, contentItem: { select: { title: true, externalKey: true } } },
    orderBy: [{ periodStart: "desc" }, { metricKey: "asc" }],
    take,
  });
}
