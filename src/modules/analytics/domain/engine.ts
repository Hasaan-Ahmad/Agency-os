// Metric aggregation and comparison engine (Architecture §13.4). Pure and server-side:
// charts receive pre-aggregated values with explicit "not available" markers and
// never compute totals themselves.
//
// Rules implemented here:
//  - INV-10: absent values stay absent (null), never zero.
//  - INV-11: SUM metrics add up; NON_ADDITIVE metrics need an observation for exactly
//    the selected range (single account); WEIGHTED_MEAN needs its weights; LAST_VALUE
//    takes the latest observation.
//  - Totals (no dimension) are never mixed with breakdown rows.
//  - Observations only count when their period lies fully inside the range;
//    overlapping ones are excluded and reported.
//  - Within one account one grain is used per sum (the one covering most days).
import { Decimal } from "@/shared/money";
import { addDays, daysBetween } from "@/shared/dates";
import { METRIC_BY_KEY } from "./catalog";

export type Grain = "DAY" | "WEEK" | "MONTH" | "PERIOD" | "LIFETIME";
const GRAIN_ORDER: Grain[] = ["DAY", "WEEK", "MONTH", "PERIOD", "LIFETIME"];

export type Obs = {
  accountId: string;
  metricKey: string;
  periodStart: string;
  periodEnd: string;
  grain: Grain;
  contentItemId: string | null;
  trafficSourceKey: string | null;
  sourceLabel: string | null;
  geoCountry: string | null;
  geoRegion: string | null;
  geoCity: string | null;
  value: string;
};

export type Range = { start: string; end: string };

export type Aggregate = {
  value: string | null;
  reason: string | null;
  /** Share of days (0..1) with data, averaged over the selected accounts. */
  coverage: number;
  excludedOverlapping: number;
};

export const lengthOf = (r: Range) => daysBetween(r.start, r.end) + 1;

/** Last N complete days ending yesterday (Architecture §13.4). */
export function presetRange(days: 7 | 30 | 90, today: string): Range {
  const end = addDays(today, -1);
  return { start: addDays(end, -(days - 1)), end };
}

/** Equal-length period immediately before `r`. */
export function previousRange(r: Range): Range {
  const n = lengthOf(r);
  return { start: addDays(r.start, -n), end: addDays(r.start, -1) };
}

export const isTotal = (o: Obs) =>
  o.contentItemId === null && o.trafficSourceKey === null && o.sourceLabel === null && o.geoCountry === null;

const inside = (o: Obs, r: Range) => o.periodStart >= r.start && o.periodEnd <= r.end;
const overlaps = (o: Obs, r: Range) => o.periodStart <= r.end && o.periodEnd >= r.start;

type Pick = { rows: Obs[]; coveredDays: number; excluded: number };

/** Chooses, for one account, the grain whose fully-inside rows cover the most days. */
function pickRows(rows: Obs[], range: Range): Pick {
  const excluded = rows.filter((o) => overlaps(o, range) && !inside(o, range)).length;
  let best: Pick = { rows: [], coveredDays: 0, excluded };
  for (const grain of GRAIN_ORDER) {
    const candidate = rows.filter((o) => o.grain === grain && inside(o, range));
    if (candidate.length === 0) continue;
    const days = new Set<string>();
    for (const o of candidate) for (let d = o.periodStart; d <= o.periodEnd; d = addDays(d, 1)) days.add(d);
    if (days.size > best.coveredDays) best = { rows: candidate, coveredDays: days.size, excluded };
  }
  return best;
}

function totalsFor(observations: Obs[], metricKey: string, accountId: string) {
  return observations.filter((o) => o.accountId === accountId && o.metricKey === metricKey && isTotal(o));
}

const unavailable = (reason: string, coverage = 0, excludedOverlapping = 0): Aggregate => ({
  value: null,
  reason,
  coverage,
  excludedOverlapping,
});

/** Aggregates one canonical metric over the accounts and range, following its definition. */
export function aggregateMetric(observations: Obs[], metricKey: string, accountIds: string[], range: Range): Aggregate {
  const result = aggregateCore(observations, metricKey, accountIds, range);
  if (result.value === null && result.reason?.startsWith("No data")) {
    // Breakdown rows never stand in for totals (§13.4); say why the card is empty.
    const onlyBreakdown = observations.some((o) => o.metricKey === metricKey && accountIds.includes(o.accountId) && !isTotal(o) && overlaps(o, range));
    if (onlyBreakdown) {
      return { ...result, reason: "Only a breakdown (by source, page or location) was imported for these dates. Import a report without a breakdown for totals." };
    }
  }
  return result;
}

function aggregateCore(observations: Obs[], metricKey: string, accountIds: string[], range: Range): Aggregate {
  const def = METRIC_BY_KEY.get(metricKey);
  if (!def) return unavailable("Unknown metric");
  if (accountIds.length === 0) return unavailable("No accounts selected");
  const n = lengthOf(range);

  if (def.aggregation === "NON_ADDITIVE") {
    if (accountIds.length > 1) {
      return unavailable(`${def.label} cannot be added across accounts (the same people may be counted twice). Select one account.`);
    }
    const exact = totalsFor(observations, metricKey, accountIds[0]!).find(
      (o) => o.periodStart === range.start && o.periodEnd === range.end,
    );
    if (!exact) return unavailable(`Not available for this range: ${def.label} is only shown when the source reports exactly these dates.`);
    return { value: new Decimal(exact.value).toString(), reason: null, coverage: 1, excludedOverlapping: 0 };
  }

  if (def.aggregation === "WEIGHTED_MEAN") {
    // Prefer Σ total ÷ Σ weight; otherwise weight each average by its own weight row.
    const total = aggregateMetric(observations, "total_time_on_page_sec", accountIds, range);
    const weight = aggregateMetric(observations, def.weightMetricKey ?? "views", accountIds, range);
    if (metricKey === "avg_time_on_page_sec" && total.value !== null && weight.value !== null && !new Decimal(weight.value).isZero()) {
      if (total.coverage === weight.coverage) {
        return {
          value: new Decimal(total.value).div(weight.value).toDecimalPlaces(2).toString(),
          reason: null,
          coverage: total.coverage,
          excludedOverlapping: total.excludedOverlapping,
        };
      }
    }
    let weighted = new Decimal(0);
    let weights = new Decimal(0);
    let covered = 0;
    let excluded = 0;
    for (const accountId of accountIds) {
      const picked = pickRows(totalsFor(observations, metricKey, accountId), range);
      excluded += picked.excluded;
      covered += picked.coveredDays;
      const weightRows = totalsFor(observations, def.weightMetricKey ?? "views", accountId);
      for (const o of picked.rows) {
        const w = weightRows.find((x) => x.periodStart === o.periodStart && x.periodEnd === o.periodEnd);
        if (!w) return unavailable(`Not available: ${def.label} needs matching ${def.weightMetricKey} values to be combined.`);
        weighted = weighted.plus(new Decimal(o.value).times(w.value));
        weights = weights.plus(w.value);
      }
    }
    const coverage = covered / (n * accountIds.length);
    if (covered === 0) return unavailable("No data for this range", 0, excluded);
    if (weights.isZero()) return unavailable("Not available: no views to weight by", coverage, excluded);
    return { value: weighted.div(weights).toDecimalPlaces(2).toString(), reason: null, coverage, excludedOverlapping: excluded };
  }

  if (def.aggregation === "LAST_VALUE") {
    let sum = new Decimal(0);
    let found = 0;
    for (const accountId of accountIds) {
      const latest = totalsFor(observations, metricKey, accountId)
        .filter((o) => inside(o, range))
        .sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : a.periodEnd > b.periodEnd ? -1 : 0))[0];
      if (latest) {
        sum = sum.plus(latest.value);
        found++;
      }
    }
    if (found === 0) return unavailable("No data for this range");
    return {
      value: sum.toString(),
      reason: found < accountIds.length ? `Only ${found} of ${accountIds.length} accounts reported ${def.label.toLowerCase()}.` : null,
      coverage: found / accountIds.length,
      excludedOverlapping: 0,
    };
  }

  // SUM and MAX
  let result: Decimal | null = null;
  let covered = 0;
  let excluded = 0;
  for (const accountId of accountIds) {
    const picked = pickRows(totalsFor(observations, metricKey, accountId), range);
    excluded += picked.excluded;
    covered += picked.coveredDays;
    for (const o of picked.rows) {
      const v = new Decimal(o.value);
      result = result === null ? v : def.aggregation === "MAX" ? Decimal.max(result, v) : result.plus(v);
    }
  }
  const coverage = covered / (n * accountIds.length);
  if (result === null) {
    return unavailable(excluded > 0 ? `No data fully inside this range (${excluded} value(s) overlap its edges).` : "No data for this range", 0, excluded);
  }
  return { value: result.toString(), reason: null, coverage, excludedOverlapping: excluded };
}

export type Comparison = {
  current: Aggregate;
  previous: Aggregate;
  deltaAbs: string | null;
  deltaPct: string | null;
  partial: boolean;
};

/** Current vs previous equal-length period, with identical rules (§13.4). */
export function compareMetric(observations: Obs[], metricKey: string, accountIds: string[], range: Range): Comparison {
  const current = aggregateMetric(observations, metricKey, accountIds, range);
  const previous = aggregateMetric(observations, metricKey, accountIds, previousRange(range));
  let deltaAbs: string | null = null;
  let deltaPct: string | null = null;
  if (current.value !== null && previous.value !== null) {
    const diff = new Decimal(current.value).minus(previous.value);
    deltaAbs = diff.toString();
    if (!new Decimal(previous.value).isZero()) deltaPct = diff.div(previous.value).times(100).toDecimalPlaces(1).toString();
  }
  const partial =
    current.value !== null && previous.value !== null && (current.coverage < 1 || previous.coverage < 1 || current.coverage !== previous.coverage);
  return { current, previous, deltaAbs, deltaPct, partial };
}

export type SeriesPoint = { date: string; value: number | null };

/** Daily series of a SUM metric from day-grain totals; days without data are null (gaps). */
export function dailySeries(observations: Obs[], metricKey: string, accountIds: string[], range: Range): SeriesPoint[] {
  const byDate = new Map<string, Decimal>();
  for (const o of observations) {
    if (o.metricKey !== metricKey || o.grain !== "DAY" || !isTotal(o) || !accountIds.includes(o.accountId) || !inside(o, range)) continue;
    byDate.set(o.periodStart, (byDate.get(o.periodStart) ?? new Decimal(0)).plus(o.value));
  }
  const points: SeriesPoint[] = [];
  for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
    const v = byDate.get(d);
    points.push({ date: d, value: v === undefined ? null : v.toNumber() });
  }
  return points;
}

export type BreakdownRow = { key: string; label: string; value: string };

/** Traffic sources: sessions preferred, else views; breakdown rows only (§13.4). */
export function trafficSources(observations: Obs[], accountIds: string[], range: Range) {
  for (const metricKey of ["sessions", "views"]) {
    const rows = observations.filter(
      (o) =>
        o.metricKey === metricKey &&
        o.trafficSourceKey !== null &&
        o.contentItemId === null &&
        o.geoCountry === null &&
        accountIds.includes(o.accountId) &&
        inside(o, range),
    );
    if (rows.length === 0) continue;
    const sums = new Map<string, Decimal>();
    for (const o of rows) sums.set(o.trafficSourceKey!, (sums.get(o.trafficSourceKey!) ?? new Decimal(0)).plus(o.value));
    const breakdownTotal = [...sums.values()].reduce((a, b) => a.plus(b), new Decimal(0));
    const total = aggregateMetric(observations, metricKey, accountIds, range);
    const unattributed =
      total.value !== null && new Decimal(total.value).greaterThan(breakdownTotal) ? new Decimal(total.value).minus(breakdownTotal).toString() : null;
    return {
      metricKey,
      rows: [...sums.entries()].map(([key, value]) => ({ key, value: value.toString() })).sort((a, b) => Number(b.value) - Number(a.value)),
      unattributed,
    };
  }
  return null;
}

/** Content ranked by a SUM metric; items without the metric are listed last as "no data". */
export function topContent(observations: Obs[], metricKey: string, accountIds: string[], range: Range, contentIds: string[]) {
  const sums = new Map<string, Decimal>();
  let excluded = 0;
  for (const o of observations) {
    if (o.metricKey !== metricKey || o.contentItemId === null || o.trafficSourceKey !== null || o.geoCountry !== null) continue;
    if (!accountIds.includes(o.accountId)) continue;
    if (!inside(o, range)) {
      if (overlaps(o, range)) excluded++;
      continue;
    }
    sums.set(o.contentItemId, (sums.get(o.contentItemId) ?? new Decimal(0)).plus(o.value));
  }
  const ranked = [...sums.entries()]
    .sort((a, b) => b[1].comparedTo(a[1]))
    .map(([id, v]) => ({ contentItemId: id, value: v.toString() as string | null }));
  const missing = contentIds.filter((id) => !sums.has(id)).map((id) => ({ contentItemId: id, value: null }));
  return { rows: [...ranked, ...missing], excludedOverlapping: excluded };
}

export type GeoLevel = "country" | "region" | "city";

/** Audience location at exactly the levels the source provided (INV-16). */
export function audienceLocation(observations: Obs[], metricKey: string, accountIds: string[], range: Range, level: GeoLevel) {
  const def = METRIC_BY_KEY.get(metricKey);
  const rows = observations.filter(
    (o) => o.metricKey === metricKey && o.geoCountry !== null && o.contentItemId === null && accountIds.includes(o.accountId) && inside(o, range),
  );
  const levelOf = (o: Obs): GeoLevel => (o.geoCity ? "city" : o.geoRegion ? "region" : "country");
  const available = (["country", "region", "city"] as GeoLevel[]).filter((l) => rows.some((o) => levelOf(o) === l));
  const atLevel = rows.filter((o) => levelOf(o) === level);
  const groups = new Map<string, { country: string; region: string | null; city: string | null; value: Decimal; periodEnd: string }>();
  for (const o of atLevel) {
    const key = [o.accountId, o.geoCountry, o.geoRegion ?? "", o.geoCity ?? ""].join("|");
    const existing = groups.get(key);
    if (def?.aggregation === "LAST_VALUE") {
      if (!existing || o.periodEnd > existing.periodEnd) {
        groups.set(key, { country: o.geoCountry!, region: o.geoRegion, city: o.geoCity, value: new Decimal(o.value), periodEnd: o.periodEnd });
      }
    } else {
      groups.set(key, {
        country: o.geoCountry!,
        region: o.geoRegion,
        city: o.geoCity,
        value: (existing?.value ?? new Decimal(0)).plus(o.value),
        periodEnd: o.periodEnd,
      });
    }
  }
  // Merge accounts per place.
  const merged = new Map<string, { country: string; region: string | null; city: string | null; value: Decimal }>();
  for (const g of groups.values()) {
    const key = [g.country, g.region ?? "", g.city ?? ""].join("|");
    const m = merged.get(key);
    merged.set(key, { ...g, value: (m?.value ?? new Decimal(0)).plus(g.value) });
  }
  return {
    available,
    rows: [...merged.values()].sort((a, b) => b.value.comparedTo(a.value)).map((r) => ({ ...r, value: r.value.toString() })),
  };
}
