// Canonical metric catalog and traffic-source taxonomy (Architecture §11.7, §13.4).
// Pure data: seeded into the database and used by the aggregation engine.
// Changing a metric's unit or aggregation is an invariant change (INV-11) — needs an ADR.

export type MetricUnit = "COUNT" | "SECONDS" | "CURRENCY" | "RATIO" | "PERCENT";
export type MetricAggregation = "SUM" | "NON_ADDITIVE" | "WEIGHTED_MEAN" | "LAST_VALUE" | "MAX";

export type MetricDef = {
  key: string;
  label: string;
  unit: MetricUnit;
  aggregation: MetricAggregation;
  weightMetricKey?: string;
  description: string;
};

export const METRICS: readonly MetricDef[] = [
  { key: "views", label: "Views", unit: "COUNT", aggregation: "SUM", description: "Page views or platform-reported views." },
  { key: "sessions", label: "Sessions", unit: "COUNT", aggregation: "SUM", description: "Website sessions (visits)." },
  {
    key: "unique_visitors",
    label: "Unique visitors",
    unit: "COUNT",
    aggregation: "NON_ADDITIVE",
    description: "Distinct visitors in the reported period. Never summed across periods or accounts.",
  },
  {
    key: "avg_time_on_page_sec",
    label: "Average time on page",
    unit: "SECONDS",
    aggregation: "WEIGHTED_MEAN",
    weightMetricKey: "views",
    description: "Average time per page view, combined only when weighted by views.",
  },
  { key: "total_time_on_page_sec", label: "Total time on page", unit: "SECONDS", aggregation: "SUM", description: "Total time spent on pages." },
  { key: "conversions", label: "Conversions", unit: "COUNT", aggregation: "SUM", description: "Conversions as defined by the source tool." },
  { key: "reach", label: "Reach", unit: "COUNT", aggregation: "NON_ADDITIVE", description: "Distinct accounts reached. Never summed." },
  { key: "impressions", label: "Impressions", unit: "COUNT", aggregation: "SUM", description: "Times content was shown." },
  { key: "likes", label: "Likes", unit: "COUNT", aggregation: "SUM", description: "Likes or reactions." },
  { key: "comments", label: "Comments", unit: "COUNT", aggregation: "SUM", description: "Comments." },
  { key: "shares", label: "Shares", unit: "COUNT", aggregation: "SUM", description: "Shares or reposts." },
  { key: "saves", label: "Saves", unit: "COUNT", aggregation: "SUM", description: "Saves or bookmarks." },
  { key: "followers", label: "Followers", unit: "COUNT", aggregation: "LAST_VALUE", description: "Follower count at the end of the period." },
  {
    key: "reported_revenue",
    label: "Reported revenue",
    unit: "CURRENCY",
    aggregation: "SUM",
    description: "Revenue as reported by the source. Not accounting data (INV-17).",
  },
  { key: "orders", label: "Orders", unit: "COUNT", aggregation: "SUM", description: "Orders as reported by the source." },
];

export const METRIC_BY_KEY: ReadonlyMap<string, MetricDef> = new Map(METRICS.map((m) => [m.key, m]));

export const TRAFFIC_SOURCES = [
  { key: "direct", label: "Direct" },
  { key: "organic_search", label: "Organic search" },
  { key: "paid_search", label: "Paid search" },
  { key: "organic_social", label: "Organic social" },
  { key: "paid_social", label: "Paid social" },
  { key: "email", label: "Email" },
  { key: "referral", label: "Referral" },
  { key: "display", label: "Display" },
  { key: "affiliate", label: "Affiliate" },
  { key: "other", label: "Other" },
  { key: "unknown", label: "Unknown" },
] as const;

export type TrafficSourceKey = (typeof TRAFFIC_SOURCES)[number]["key"];
export const TRAFFIC_SOURCE_LABEL: Record<string, string> = Object.fromEntries(TRAFFIC_SOURCES.map((s) => [s.key, s.label]));

export const TRAFFIC_RULES_VERSION = "traffic_v1";

const SEARCH_ENGINES = ["google", "bing", "yahoo", "duckduckgo", "baidu", "yandex", "ecosia", "brave"];
const SOCIAL = ["facebook", "instagram", "tiktok", "linkedin", "twitter", "x.com", "t.co", "youtube", "pinterest", "reddit", "threads", "snapchat", "lnkd.in", "fb"];

/**
 * Deterministic raw source/medium → canonical traffic source (traffic_v1).
 * Unknown labels map to "other"; the raw label is always kept separately.
 */
export function classifyTrafficSource(raw: string): TrafficSourceKey {
  const label = raw.trim().toLowerCase();
  if (!label || label === "(not set)" || label === "unknown" || label === "unassigned") return "unknown";
  const [sourcePart = "", mediumPart = ""] = label.split("/").map((p) => p.trim());
  const has = (list: string[]) => list.some((s) => sourcePart.includes(s) || label.includes(s));

  // Channel-group names used by many analytics tools.
  const direct: Record<string, TrafficSourceKey> = {
    direct: "direct",
    "(direct)": "direct",
    "organic search": "organic_search",
    "paid search": "paid_search",
    "organic social": "organic_social",
    "paid social": "paid_social",
    social: "organic_social",
    email: "email",
    referral: "referral",
    display: "display",
    affiliates: "affiliate",
    affiliate: "affiliate",
    newsletter: "email",
  };
  if (direct[label]) return direct[label];
  if (sourcePart === "(direct)" || (sourcePart === "direct" && (mediumPart === "" || mediumPart === "(none)"))) return "direct";

  const paid = ["cpc", "ppc", "paid", "paidsearch", "paid_search", "cpm", "cpv"].some((m) => mediumPart === m || mediumPart.startsWith(`${m}`));
  if (["email", "e-mail", "newsletter"].includes(mediumPart) || sourcePart.includes("newsletter") || sourcePart.includes("mailchimp")) return "email";
  if (["display", "banner", "cpm"].includes(mediumPart)) return "display";
  if (mediumPart === "affiliate") return "affiliate";
  if (has(SOCIAL)) return paid ? "paid_social" : "organic_social";
  if (has(SEARCH_ENGINES)) return paid ? "paid_search" : "organic_search";
  if (paid) return "paid_search";
  if (mediumPart === "organic") return "organic_search";
  if (mediumPart === "referral") return "referral";
  if (mediumPart === "social") return "organic_social";
  return "other";
}
