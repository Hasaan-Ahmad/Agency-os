import { describe, expect, it } from "vitest";
import { addDays } from "@/shared/dates";
import {
  aggregateMetric,
  audienceLocation,
  compareMetric,
  dailySeries,
  presetRange,
  previousRange,
  topContent,
  trafficSources,
  type Obs,
} from "./engine";

const base: Omit<Obs, "metricKey" | "periodStart" | "periodEnd" | "value"> = {
  accountId: "A",
  grain: "DAY",
  contentItemId: null,
  trafficSourceKey: null,
  sourceLabel: null,
  geoCountry: null,
  geoRegion: null,
  geoCity: null,
};
const day = (metricKey: string, date: string, value: string, extra: Partial<Obs> = {}): Obs => ({
  ...base,
  metricKey,
  periodStart: date,
  periodEnd: date,
  value,
  ...extra,
});
const daily = (metricKey: string, start: string, days: number, value: (i: number) => string, extra: Partial<Obs> = {}) =>
  Array.from({ length: days }, (_, i) => day(metricKey, addDays(start, i), value(i), extra));

describe("date ranges (§13.4)", () => {
  it("presets end yesterday and previous periods have equal length", () => {
    expect(presetRange(7, "2026-12-07")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(previousRange({ start: "2026-11-30", end: "2026-12-06" })).toEqual({ start: "2026-11-23", end: "2026-11-29" });
  });
});

describe("SUM metrics", () => {
  const range = { start: "2026-12-01", end: "2026-12-07" };

  it("sums day values and reports full coverage", () => {
    const obs = daily("views", "2026-12-01", 7, () => "10");
    expect(aggregateMetric(obs, "views", ["A"], range)).toMatchObject({ value: "70", coverage: 1 });
  });

  it("INV-10: missing days are not zero — the value is partial, no data is null", () => {
    const obs = daily("views", "2026-12-01", 3, () => "10");
    const r = aggregateMetric(obs, "views", ["A"], range);
    expect(r.value).toBe("30");
    expect(r.coverage).toBeCloseTo(3 / 7);
    expect(aggregateMetric([], "views", ["A"], range)).toMatchObject({ value: null });
  });

  it("a literal zero is kept as zero", () => {
    expect(aggregateMetric([day("views", "2026-12-02", "0")], "views", ["A"], range).value).toBe("0");
  });

  it("excludes values overlapping the range edge and says so", () => {
    const monthly: Obs = { ...base, metricKey: "views", periodStart: "2026-11-01", periodEnd: "2026-11-30", grain: "MONTH", value: "900" };
    const r = aggregateMetric([monthly], "views", ["A"], { start: "2026-11-15", end: "2026-12-14" });
    expect(r.value).toBeNull();
    expect(r.excludedOverlapping).toBe(1);
    expect(aggregateMetric([monthly], "views", ["A"], { start: "2026-11-01", end: "2026-11-30" }).value).toBe("900");
  });

  it("never mixes grains in one sum", () => {
    const obs = [
      ...daily("views", "2026-11-01", 30, () => "10"),
      { ...base, metricKey: "views", periodStart: "2026-11-01", periodEnd: "2026-11-30", grain: "MONTH" as const, value: "300" },
    ];
    expect(aggregateMetric(obs, "views", ["A"], { start: "2026-11-01", end: "2026-11-30" }).value).toBe("300");
  });

  it("ignores breakdown rows (no double counting)", () => {
    const obs = [day("views", "2026-12-01", "10"), day("views", "2026-12-01", "7", { trafficSourceKey: "direct" })];
    expect(aggregateMetric(obs, "views", ["A"], range).value).toBe("10");
  });

  it("explains an empty card when only a breakdown was imported", () => {
    const obs = [day("views", "2026-12-01", "7", { trafficSourceKey: "direct" })];
    const r = aggregateMetric(obs, "views", ["A"], range);
    expect(r.value).toBeNull();
    expect(r.reason).toMatch(/Only a breakdown/);
    expect(aggregateMetric([], "views", ["A"], range).reason).toBe("No data for this range");
  });

  it("adds accounts together", () => {
    const obs = [day("views", "2026-12-01", "10"), day("views", "2026-12-01", "5", { accountId: "B" })];
    expect(aggregateMetric(obs, "views", ["A", "B"], range).value).toBe("15");
    expect(aggregateMetric(obs, "views", ["A"], range).value).toBe("10");
  });
});

describe("non-additive metrics (INV-11)", () => {
  const range = { start: "2026-12-01", end: "2026-12-07" };
  it("requires an observation for exactly the range", () => {
    const daysOnly = daily("unique_visitors", "2026-12-01", 7, () => "100");
    expect(aggregateMetric(daysOnly, "unique_visitors", ["A"], range).value).toBeNull();
    const exact: Obs = { ...base, metricKey: "unique_visitors", periodStart: "2026-12-01", periodEnd: "2026-12-07", grain: "PERIOD", value: "420" };
    expect(aggregateMetric([exact], "unique_visitors", ["A"], range).value).toBe("420");
  });
  it("is never summed across accounts", () => {
    const r = aggregateMetric([], "reach", ["A", "B"], range);
    expect(r.value).toBeNull();
    expect(r.reason).toMatch(/across accounts/);
  });
});

describe("weighted mean and last value", () => {
  const range = { start: "2026-12-01", end: "2026-12-02" };
  it("weights average time by views", () => {
    const obs = [
      day("avg_time_on_page_sec", "2026-12-01", "60"),
      day("views", "2026-12-01", "100"),
      day("avg_time_on_page_sec", "2026-12-02", "30"),
      day("views", "2026-12-02", "300"),
    ];
    // (60×100 + 30×300) / 400 = 37.5
    expect(aggregateMetric(obs, "avg_time_on_page_sec", ["A"], range).value).toBe("37.5");
  });
  it("is unavailable when weights are missing", () => {
    const r = aggregateMetric([day("avg_time_on_page_sec", "2026-12-01", "60")], "avg_time_on_page_sec", ["A"], range);
    expect(r.value).toBeNull();
  });
  it("prefers total time ÷ views when totals exist", () => {
    const obs = [day("total_time_on_page_sec", "2026-12-01", "500"), day("views", "2026-12-01", "100")];
    expect(aggregateMetric(obs, "avg_time_on_page_sec", ["A"], { start: "2026-12-01", end: "2026-12-01" }).value).toBe("5");
  });
  it("followers take the latest value", () => {
    const obs = [day("followers", "2026-12-01", "1000"), day("followers", "2026-12-02", "1010")];
    expect(aggregateMetric(obs, "followers", ["A"], range).value).toBe("1010");
  });
});

describe("comparison with the previous period", () => {
  const range = { start: "2026-12-08", end: "2026-12-14" };
  it("computes absolute and percentage change", () => {
    const obs = [...daily("views", "2026-12-01", 7, () => "10"), ...daily("views", "2026-12-08", 7, () => "15")];
    const c = compareMetric(obs, "views", ["A"], range);
    expect(c).toMatchObject({ deltaAbs: "35", deltaPct: "50", partial: false });
  });
  it("percentage is unavailable when the previous value is zero or missing", () => {
    const zeros = [...daily("views", "2026-12-01", 7, () => "0"), ...daily("views", "2026-12-08", 7, () => "5")];
    expect(compareMetric(zeros, "views", ["A"], range).deltaPct).toBeNull();
    expect(compareMetric(daily("views", "2026-12-08", 7, () => "5"), "views", ["A"], range).deltaAbs).toBeNull();
  });
  it("flags partial data when coverage differs", () => {
    const obs = [...daily("views", "2026-12-01", 3, () => "10"), ...daily("views", "2026-12-08", 7, () => "15")];
    expect(compareMetric(obs, "views", ["A"], range).partial).toBe(true);
  });
});

describe("charts", () => {
  const range = { start: "2026-12-01", end: "2026-12-03" };
  it("daily series leaves gaps as null", () => {
    const s = dailySeries([day("views", "2026-12-01", "4"), day("views", "2026-12-03", "6")], "views", ["A"], range);
    expect(s).toEqual([
      { date: "2026-12-01", value: 4 },
      { date: "2026-12-02", value: null },
      { date: "2026-12-03", value: 6 },
    ]);
  });

  it("traffic sources prefer sessions and report unattributed traffic", () => {
    const obs = [
      day("sessions", "2026-12-01", "100"),
      day("sessions", "2026-12-01", "60", { trafficSourceKey: "organic_search", sourceLabel: "google / organic" }),
      day("sessions", "2026-12-01", "30", { trafficSourceKey: "direct", sourceLabel: "(direct) / (none)" }),
    ];
    const t = trafficSources(obs, ["A"], range);
    expect(t?.metricKey).toBe("sessions");
    expect(t?.rows[0]).toEqual({ key: "organic_search", value: "60" });
    expect(t?.unattributed).toBe("10");
  });

  it("top content lists items without data last, not as zero", () => {
    const obs = [day("views", "2026-12-01", "5", { contentItemId: "c1" }), day("views", "2026-12-02", "9", { contentItemId: "c2" })];
    const t = topContent(obs, "views", ["A"], range, ["c1", "c2", "c3"]);
    expect(t.rows).toEqual([
      { contentItemId: "c2", value: "9" },
      { contentItemId: "c1", value: "5" },
      { contentItemId: "c3", value: null },
    ]);
  });

  it("audience location offers only levels the source provided (INV-16)", () => {
    const obs = [day("sessions", "2026-12-01", "50", { geoCountry: "PK" }), day("sessions", "2026-12-01", "20", { geoCountry: "US" })];
    const loc = audienceLocation(obs, "sessions", ["A"], range, "country");
    expect(loc.available).toEqual(["country"]);
    expect(loc.rows.map((r) => [r.country, r.value])).toEqual([
      ["PK", "50"],
      ["US", "20"],
    ]);
    expect(audienceLocation(obs, "sessions", ["A"], range, "city").rows).toEqual([]);
  });
});
