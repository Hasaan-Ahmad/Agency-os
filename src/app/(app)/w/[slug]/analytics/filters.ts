// Shared query-string parsing for the analytics overview and report.
import type { GeoLevel } from "@/modules/analytics/domain/engine";

export type AnalyticsSearch = { days?: string; client?: string; account?: string | string[]; geo?: string; content?: string };

export function parseFilters(sp: AnalyticsSearch) {
  const days = sp.days === "7" ? 7 : sp.days === "90" ? 90 : 30;
  const accountIds = (Array.isArray(sp.account) ? sp.account : sp.account ? [sp.account] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const geoLevel: GeoLevel = sp.geo === "region" || sp.geo === "city" ? sp.geo : "country";
  const contentMetric = sp.content === "conversions" ? "conversions" : "views";
  const clientId = sp.client && /^[0-9a-f-]{36}$/i.test(sp.client) ? sp.client : undefined;
  return { days: days as 7 | 30 | 90, accountIds, geoLevel, contentMetric: contentMetric as "views" | "conversions", clientId };
}

export function toQuery(f: ReturnType<typeof parseFilters>, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  p.set("days", String(f.days));
  if (f.clientId) p.set("client", f.clientId);
  for (const a of f.accountIds) p.append("account", a);
  p.set("geo", f.geoLevel);
  p.set("content", f.contentMetric);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}
