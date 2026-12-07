// Source adapters (Architecture §17.3). Three structural adapters cover the shapes
// marketing exports take; provider knowledge lives in the user's mapping (data),
// never in code. Pure: rows in, normalized records and per-row outcomes out.
import { z } from "zod";
import { METRIC_BY_KEY, classifyTrafficSource } from "@/modules/analytics/domain/catalog";
import {
  DEFAULT_MISSING_TOKENS,
  canonicalUrl,
  contentKeyFromPath,
  contentTypeOf,
  countryCode,
  inferDateFormat,
  isMissing,
  parseDate,
  parseNumber,
  type ContentType,
  type DateFormat,
} from "./parse";
import { isValidCalendarDate } from "@/shared/dates";

export const ADAPTER_VERSION = "1";
export const ADAPTERS = {
  timeseries: { label: "Time series — one row per day or month", hint: "Website traffic, account insights or sales over time." },
  content_performance: { label: "Content — one row per page or post", hint: "Top pages, post or reel performance exports." },
  breakdown: { label: "Breakdown — one row per source or location", hint: "Traffic acquisition or audience location reports." },
} as const;
export type AdapterId = keyof typeof ADAPTERS;

export const COLUMN_ROLES = [
  "ignore",
  "date",
  "period_start",
  "period_end",
  "metric",
  "content_id",
  "content_url",
  "content_title",
  "content_type",
  "published_at",
  "traffic_source",
  "country",
  "region",
  "city",
] as const;

const columnSchema = z.object({
  role: z.enum(COLUMN_ROLES),
  metricKey: z.string().optional(),
});
export type ColumnMapping = z.infer<typeof columnSchema>;

export const mappingSchema = z.object({
  adapterId: z.enum(["timeseries", "content_performance", "breakdown"]),
  columns: z.record(z.string(), columnSchema),
  dateFormat: z.enum(["auto", "YMD", "DMY", "MDY"]).default("auto"),
  /** Period for files without date columns (breakdown, lifetime content exports). */
  periodStart: z.string().optional(),
  periodEnd: z.string().optional(),
  currency: z.string().length(3).optional(),
  inFileDuplicates: z.enum(["block", "keep_first", "keep_last", "exclude"]).default("block"),
  defaultContentType: z.enum(["PAGE", "POST", "REEL", "STORY", "VIDEO", "SHORT", "CAROUSEL", "EMAIL", "PRODUCT", "OTHER"]).default("OTHER"),
});
export type Mapping = z.infer<typeof mappingSchema>;

export type RowError = { code: string; column?: string; message: string };

export type NormalizedObservation = {
  metricKey: string;
  periodStart: string;
  periodEnd: string;
  grain: "DAY" | "WEEK" | "MONTH" | "PERIOD" | "LIFETIME";
  contentExternalKey: string | null;
  trafficSourceKey: string | null;
  sourceLabel: string | null;
  geoCountry: string | null;
  geoRegion: string | null;
  geoCity: string | null;
  value: string;
  currency: string | null;
  rowNumber: number;
};

export type NormalizedContent = {
  externalKey: string;
  url: string | null;
  title: string | null;
  contentType: ContentType;
  publishedAt: string | null;
};

export type RowOutcome = {
  rowNumber: number;
  status: "ACCEPTED" | "REJECTED" | "SKIPPED";
  reason: string | null;
  errors: RowError[];
  observations: number;
};

export type NormalizeResult = {
  rows: RowOutcome[];
  observations: NormalizedObservation[];
  contentItems: NormalizedContent[];
  /** Natural keys produced by more than one row (CONFLICT_IN_FILE). */
  inFileDuplicateKeys: number;
  dateFormat: DateFormat | null;
  setupErrors: string[];
};

/** Natural key of an observation within one dataset (INV-12). */
export function naturalKey(o: Pick<NormalizedObservation, "metricKey" | "periodStart" | "periodEnd" | "contentExternalKey" | "trafficSourceKey" | "sourceLabel" | "geoCountry" | "geoRegion" | "geoCity">): string {
  return [o.metricKey, o.periodStart, o.periodEnd, o.contentExternalKey, o.trafficSourceKey, o.sourceLabel, o.geoCountry, o.geoRegion, o.geoCity]
    .map((v) => v ?? "∅")
    .join("\u0001");
}

function grainOf(start: string, end: string): NormalizedObservation["grain"] {
  if (start === end) return "DAY";
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  const days = Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1;
  const nextDay = new Date(e);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  if (s.getUTCDate() === 1 && nextDay.getUTCDate() === 1 && days <= 31) return "MONTH";
  if (days === 7) return "WEEK";
  return "PERIOD";
}

const TOTAL_ROW = /^(grand\s+)?totals?\b|^sum\b|^all\b/i;

/** Applies a confirmed mapping to all rows. */
export function normalizeRows(
  headers: string[],
  rows: string[][],
  mapping: Mapping,
  ctx: { accountUrl: string | null; missingTokens?: string[] },
): NormalizeResult {
  const setupErrors: string[] = [];
  const missingTokens = ctx.missingTokens ?? DEFAULT_MISSING_TOKENS;
  const col = (role: ColumnMapping["role"]) => headers.findIndex((h) => mapping.columns[h]?.role === role);
  const metricColumns = headers
    .map((h, index) => ({ header: h, index, metricKey: mapping.columns[h]?.role === "metric" ? mapping.columns[h]?.metricKey : undefined }))
    .filter((c): c is { header: string; index: number; metricKey: string } => Boolean(c.metricKey));

  for (const c of metricColumns) {
    if (!METRIC_BY_KEY.has(c.metricKey)) setupErrors.push(`Column "${c.header}" is mapped to an unknown metric.`);
  }
  const metricKeys = metricColumns.map((c) => c.metricKey);
  if (new Set(metricKeys).size !== metricKeys.length) setupErrors.push("Two columns are mapped to the same metric. Map each metric once.");
  if (metricColumns.length === 0) setupErrors.push("Map at least one column to a metric.");

  const dateCol = col("date");
  const startCol = col("period_start");
  const endCol = col("period_end");
  const hasDateColumns = dateCol >= 0 || startCol >= 0;
  const filePeriod =
    mapping.periodStart && mapping.periodEnd && isValidCalendarDate(mapping.periodStart) && isValidCalendarDate(mapping.periodEnd)
      ? { start: mapping.periodStart, end: mapping.periodEnd }
      : null;
  if (filePeriod && filePeriod.end < filePeriod.start) setupErrors.push("The period end is before its start.");
  if (!hasDateColumns && !filePeriod) setupErrors.push("Map a date column, or enter the period this file covers.");
  if (mapping.adapterId === "timeseries" && !hasDateColumns) setupErrors.push("Time series files need a date column.");

  const contentIdCol = col("content_id");
  const contentUrlCol = col("content_url");
  const titleCol = col("content_title");
  const typeCol = col("content_type");
  const publishedCol = col("published_at");
  if (mapping.adapterId === "content_performance" && contentIdCol < 0 && contentUrlCol < 0) {
    setupErrors.push("Content files need a URL or post ID column.");
  }
  const sourceCol = col("traffic_source");
  const countryCol = col("country");
  const regionCol = col("region");
  const cityCol = col("city");
  if (mapping.adapterId === "breakdown" && sourceCol < 0 && countryCol < 0) {
    setupErrors.push("Breakdown files need a traffic source or country column.");
  }

  const needsCurrency = metricColumns.some((c) => METRIC_BY_KEY.get(c.metricKey)?.unit === "CURRENCY");
  if (needsCurrency && !mapping.currency) setupErrors.push("Choose the currency of the revenue column.");

  // Date format: all-row inference; ambiguity needs a user choice (DATE_AMBIGUOUS).
  let dateFormat: DateFormat | null = null;
  if (hasDateColumns) {
    if (mapping.dateFormat !== "auto") dateFormat = mapping.dateFormat;
    else {
      const values = rows.flatMap((r) => [dateCol >= 0 ? r[dateCol] : r[startCol], endCol >= 0 ? r[endCol] : undefined]).filter((v): v is string => !!v);
      const inferred = inferDateFormat(values);
      if (inferred === "ambiguous") setupErrors.push("Dates like 03/04/2026 could be day/month or month/day. Choose the date format.");
      else dateFormat = inferred ?? "YMD";
    }
  }

  const result: NormalizeResult = { rows: [], observations: [], contentItems: [], inFileDuplicateKeys: 0, dateFormat, setupErrors };
  if (setupErrors.length > 0) return result;

  const content = new Map<string, NormalizedContent>();
  rows.forEach((row, i) => {
    const rowNumber = i + 1;
    const cell = (index: number) => (index >= 0 ? row[index] : undefined);
    const errors: RowError[] = [];
    const firstText = row.find((c) => c.trim())?.trim() ?? "";
    if (TOTAL_ROW.test(firstText)) {
      result.rows.push({ rowNumber, status: "SKIPPED", reason: "Summary or total row", errors: [], observations: 0 });
      return;
    }

    // Period
    let period: { start: string; end: string; grain: NormalizedObservation["grain"] } | null = null;
    if (hasDateColumns && dateFormat) {
      const rawStart = cell(dateCol >= 0 ? dateCol : startCol);
      const start = rawStart && !isMissing(rawStart, missingTokens) ? parseDate(rawStart, dateFormat) : null;
      if (!start) {
        errors.push({ code: rawStart?.trim() ? "DATE_UNPARSEABLE" : "DATE_MISSING", column: headers[dateCol >= 0 ? dateCol : startCol], message: "Date could not be read" });
      } else if (endCol >= 0) {
        const rawEnd = cell(endCol);
        const end = rawEnd ? parseDate(rawEnd, dateFormat) : null;
        if (!end) errors.push({ code: "DATE_UNPARSEABLE", column: headers[endCol], message: "End date could not be read" });
        else if (end.end < start.start) errors.push({ code: "PERIOD_REVERSED", column: headers[endCol], message: "End date is before start date" });
        else period = { start: start.start, end: end.end, grain: grainOf(start.start, end.end) };
      } else {
        period = { start: start.start, end: start.end, grain: start.grain };
      }
    } else if (filePeriod) {
      period = { ...filePeriod, grain: grainOf(filePeriod.start, filePeriod.end) };
    }

    // Content
    let contentKey: string | null = null;
    if (contentIdCol >= 0 || contentUrlCol >= 0) {
      const id = cell(contentIdCol)?.trim();
      const url = cell(contentUrlCol)?.trim();
      const canonical = url ? contentKeyFromPath(url, ctx.accountUrl) : null;
      contentKey = id ? id : canonical;
      if (!contentKey) {
        errors.push({ code: "CONTENT_KEY_MISSING", column: headers[contentUrlCol >= 0 ? contentUrlCol : contentIdCol], message: "No usable URL or post ID" });
      } else if (!content.has(contentKey)) {
        const published = cell(publishedCol);
        const publishedDate = published && dateFormat ? parseDate(published, dateFormat) : published ? parseDate(published, "YMD") : null;
        content.set(contentKey, {
          externalKey: contentKey,
          url: canonical ?? (url && canonicalUrl(url)) ?? null,
          title: cell(titleCol)?.trim().slice(0, 300) || null,
          contentType: contentTypeOf(cell(typeCol), mapping.defaultContentType),
          publishedAt: publishedDate?.start ?? null,
        });
      }
    }

    // Dimensions (kept exactly at the reported level — INV-16)
    let trafficSourceKey: string | null = null;
    let sourceLabel: string | null = null;
    if (sourceCol >= 0) {
      const raw = cell(sourceCol)?.trim() ?? "";
      sourceLabel = raw.slice(0, 200) || "(not set)";
      trafficSourceKey = classifyTrafficSource(raw);
    }
    let geoCountry: string | null = null;
    let geoRegion: string | null = null;
    let geoCity: string | null = null;
    if (countryCol >= 0) {
      const raw = cell(countryCol)?.trim() ?? "";
      geoCountry = countryCode(raw);
      if (!geoCountry) errors.push({ code: "COUNTRY_UNKNOWN", column: headers[countryCol], message: `Unrecognized country "${raw.slice(0, 60)}"` });
      geoRegion = regionCol >= 0 ? cell(regionCol)?.trim().slice(0, 120) || null : null;
      geoCity = cityCol >= 0 ? cell(cityCol)?.trim().slice(0, 120) || null : null;
    }

    // Metrics
    const produced: NormalizedObservation[] = [];
    if (errors.length === 0 && period) {
      for (const m of metricColumns) {
        const raw = row[m.index];
        if (isMissing(raw, missingTokens)) continue; // INV-10: absent, not zero
        const def = METRIC_BY_KEY.get(m.metricKey)!;
        const parsed = parseNumber(raw!, { allowDuration: def.unit === "SECONDS" });
        if (!parsed.ok) {
          errors.push({ code: parsed.code, column: m.header, message: `"${raw!.slice(0, 40)}" is not a number` });
          continue;
        }
        if (parsed.value.startsWith("-") && def.unit !== "CURRENCY") {
          errors.push({ code: "NEGATIVE_COUNT", column: m.header, message: "Counts cannot be negative" });
          continue;
        }
        produced.push({
          metricKey: m.metricKey,
          periodStart: period.start,
          periodEnd: period.end,
          grain: period.grain,
          contentExternalKey: contentKey,
          trafficSourceKey,
          sourceLabel,
          geoCountry,
          geoRegion,
          geoCity,
          value: parsed.value,
          currency: def.unit === "CURRENCY" ? (mapping.currency ?? null) : null,
          rowNumber,
        });
      }
    }

    if (errors.length > 0) {
      result.rows.push({ rowNumber, status: "REJECTED", reason: errors[0]!.message, errors, observations: 0 });
    } else if (produced.length === 0) {
      result.rows.push({ rowNumber, status: "SKIPPED", reason: "No metric values in this row", errors: [], observations: 0 });
    } else {
      result.rows.push({ rowNumber, status: "ACCEPTED", reason: null, errors: [], observations: produced.length });
      result.observations.push(...produced);
    }
  });

  // In-file duplicates (§17.4 step 6): the same natural key from several rows.
  const byKey = new Map<string, NormalizedObservation[]>();
  for (const o of result.observations) {
    const k = naturalKey(o);
    byKey.set(k, [...(byKey.get(k) ?? []), o]);
  }
  const duplicates = [...byKey.values()].filter((list) => list.length > 1);
  result.inFileDuplicateKeys = duplicates.length;
  if (duplicates.length > 0 && mapping.inFileDuplicates !== "block") {
    const drop = new Set<NormalizedObservation>();
    for (const list of duplicates) {
      if (mapping.inFileDuplicates === "exclude") list.forEach((o) => drop.add(o));
      else if (mapping.inFileDuplicates === "keep_first") list.slice(1).forEach((o) => drop.add(o));
      else list.slice(0, -1).forEach((o) => drop.add(o));
    }
    result.observations = result.observations.filter((o) => !drop.has(o));
  }
  result.contentItems = [...content.values()];
  return result;
}

// ─── Proposals (the user always confirms) ──────────────────────────────────

const METRIC_SYNONYMS: [RegExp, string][] = [
  [/^(page ?views|views|screen ?page ?views|video views|plays)$/, "views"],
  [/^(sessions|visits)$/, "sessions"],
  [/^(users|unique visitors|visitors|total users|unique users)$/, "unique_visitors"],
  [/^(avg\.? time on page|average time on page)/, "avg_time_on_page_sec"],
  [/^(conversions|key events|goal completions|leads)$/, "conversions"],
  [/^(accounts reached|reach)$/, "reach"],
  [/^impressions$/, "impressions"],
  [/^(likes|reactions)$/, "likes"],
  [/^comments$/, "comments"],
  [/^(shares|reposts)$/, "shares"],
  [/^(saves|saved)$/, "saves"],
  [/^(followers|follower count)$/, "followers"],
  [/^(revenue|sales|total revenue|purchase revenue|gross sales)$/, "reported_revenue"],
  [/^(orders|transactions|purchases)$/, "orders"],
];

/** Suggests an adapter and per-column roles from header names. */
export function proposeMapping(headers: string[]): Mapping {
  const columns: Record<string, ColumnMapping> = {};
  const used = new Set<string>();
  for (const h of headers) {
    const n = h.trim().toLowerCase().replace(/\s+/g, " ");
    let role: ColumnMapping = { role: "ignore" };
    if (/^(date|day|month|period|week)$/.test(n)) role = { role: "date" };
    else if (/^(start date|from|period start)$/.test(n)) role = { role: "period_start" };
    else if (/^(end date|to|period end)$/.test(n)) role = { role: "period_end" };
    else if (/^(url|page|page path|landing page|permalink|link|page path and screen class)$/.test(n)) role = { role: "content_url" };
    else if (/^(post id|media id|video id|content id|id)$/.test(n)) role = { role: "content_id" };
    else if (/^(title|page title|caption|description|name)$/.test(n)) role = { role: "content_title" };
    else if (/^(type|post type|media type|content type|format)$/.test(n)) role = { role: "content_type" };
    else if (/^(published|publish time|publish date|posted|created)$/.test(n)) role = { role: "published_at" };
    else if (/source|medium|channel|referrer/.test(n)) role = { role: "traffic_source" };
    else if (/^(country|country name)$/.test(n)) role = { role: "country" };
    else if (/^(region|state|province)$/.test(n)) role = { role: "region" };
    else if (/^(city|town)$/.test(n)) role = { role: "city" };
    else {
      const hit = METRIC_SYNONYMS.find(([re, key]) => re.test(n) && !used.has(key));
      if (hit) {
        role = { role: "metric", metricKey: hit[1] };
        used.add(hit[1]);
      }
    }
    if (role.role !== "ignore" && role.role !== "metric" && Object.values(columns).some((c) => c.role === role.role)) role = { role: "ignore" };
    columns[h] = role;
  }
  const roles = Object.values(columns).map((c) => c.role);
  const adapterId: AdapterId = roles.includes("content_url") || roles.includes("content_id")
    ? "content_performance"
    : roles.includes("traffic_source") || roles.includes("country")
      ? "breakdown"
      : "timeseries";
  return mappingSchema.parse({ adapterId, columns });
}
