import { describe, expect, it } from "vitest";
import { classifyTrafficSource } from "@/modules/analytics/domain/catalog";
import { mappingSchema, naturalKey, normalizeRows, proposeMapping } from "./adapters";
import {
  FileFormatError,
  canonicalUrl,
  contentKeyFromPath,
  countryCode,
  decodeText,
  inferDateFormat,
  parseDate,
  parseNumber,
  parseTable,
} from "./parse";

const enc = (s: string) => new TextEncoder().encode(s);

describe("file parsing (§17.4)", () => {
  it("detects delimiter, header row and BOM", () => {
    const t = parseTable(enc("﻿Date;Views;Sessions\n2026-12-01;1.234;800\n\n2026-12-02;900;700\n"));
    expect(t.delimiter).toBe(";");
    expect(t.headers).toEqual(["Date", "Views", "Sessions"]);
    expect(t.rows).toHaveLength(2);
  });

  it("skips title lines above the header", () => {
    const t = parseTable(enc("Traffic report\n\nPage,Views\n/home,10\n"));
    expect(t.headers).toEqual(["Page", "Views"]);
  });

  it("falls back to Windows-1252 and decodes UTF-16 by BOM", () => {
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])).text).toBe("café");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0x00])).text).toBe("A");
  });

  it("refuses xlsx and binary files with a clear message", () => {
    expect(() => parseTable(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toThrow(FileFormatError);
    expect(() => parseTable(new Uint8Array([0x41, 0x00, 0x42]))).toThrow(/not a text/);
  });

  it("deduplicates repeated header names", () => {
    expect(parseTable(enc("Views,Views,\n1,2,3\n")).headers).toEqual(["Views", "Views (2)", "Column 3"]);
  });
});

describe("value parsing", () => {
  it("reads international number formats", () => {
    expect(parseNumber("1,234.5")).toEqual({ ok: true, value: "1234.5" });
    expect(parseNumber("1.234,5")).toEqual({ ok: true, value: "1234.5" });
    expect(parseNumber("1.234.567")).toEqual({ ok: true, value: "1234567" });
    expect(parseNumber("12,5")).toEqual({ ok: true, value: "12.5" });
    expect(parseNumber("1 234")).toEqual({ ok: true, value: "1234" });
    expect(parseNumber("$1,200.00")).toEqual({ ok: true, value: "1200.00" });
    expect(parseNumber("(15)")).toEqual({ ok: true, value: "-15" });
    expect(parseNumber("0")).toEqual({ ok: true, value: "0" });
  });

  it("refuses ambiguous or lossy values", () => {
    expect(parseNumber("1.2K")).toMatchObject({ ok: false, code: "NUMBER_UNPARSEABLE" });
    expect(parseNumber("12%")).toMatchObject({ ok: false, code: "PERCENT_NOT_ALLOWED" });
    expect(parseNumber("abc")).toMatchObject({ ok: false });
  });

  it("converts durations only for time metrics", () => {
    expect(parseNumber("00:01:30", { allowDuration: true })).toEqual({ ok: true, value: "90" });
    expect(parseNumber("2:05", { allowDuration: true })).toEqual({ ok: true, value: "125" });
    expect(parseNumber("00:01:30")).toMatchObject({ ok: false });
  });

  it("parses dates, months and infers day/month order", () => {
    expect(parseDate("2026-12-01", "YMD")).toEqual({ start: "2026-12-01", end: "2026-12-01", grain: "DAY" });
    expect(parseDate("20261201", "YMD")?.start).toBe("2026-12-01");
    expect(parseDate("13/11/2026", "DMY")?.start).toBe("2026-11-13");
    expect(parseDate("11/13/2026", "MDY")?.start).toBe("2026-11-13");
    expect(parseDate("Nov 2026", "YMD")).toEqual({ start: "2026-11-01", end: "2026-11-30", grain: "MONTH" });
    expect(parseDate("2026-02", "YMD")).toEqual({ start: "2026-02-01", end: "2026-02-28", grain: "MONTH" });
    expect(parseDate("Dec 3, 2026", "YMD")?.start).toBe("2026-12-03");
    expect(parseDate("2026-02-30", "YMD")).toBeNull();
    expect(inferDateFormat(["13/11/2026", "01/12/2026"])).toBe("DMY");
    expect(inferDateFormat(["11/13/2026"])).toBe("MDY");
    expect(inferDateFormat(["03/04/2026"])).toBe("ambiguous");
    expect(inferDateFormat(["2026-12-01"])).toBe("YMD");
  });

  it("recognizes countries by code, name and common alias", () => {
    expect(countryCode("Pakistan")).toBe("PK");
    expect(countryCode("pk")).toBe("PK");
    expect(countryCode("United States")).toBe("US");
    expect(countryCode("USA")).toBe("US");
    expect(countryCode("Atlantis")).toBeNull();
  });

  it("canonicalizes content URLs (§13.4)", () => {
    expect(canonicalUrl("HTTPS://Acme.com/Blog/Post/?utm_source=x&id=2#top")).toBe("https://acme.com/Blog/Post?id=2");
    expect(contentKeyFromPath("/pricing/", "https://www.acme.com")).toBe("https://www.acme.com/pricing");
    expect(canonicalUrl("javascript:alert(1)")).toBeNull();
  });

  it("maps raw traffic labels to the canonical taxonomy", () => {
    expect(classifyTrafficSource("google / organic")).toBe("organic_search");
    expect(classifyTrafficSource("google / cpc")).toBe("paid_search");
    expect(classifyTrafficSource("(direct) / (none)")).toBe("direct");
    expect(classifyTrafficSource("Organic Social")).toBe("organic_social");
    expect(classifyTrafficSource("instagram / paid")).toBe("paid_social");
    expect(classifyTrafficSource("newsletter / email")).toBe("email");
    expect(classifyTrafficSource("partner.com / referral")).toBe("referral");
    expect(classifyTrafficSource("something odd")).toBe("other");
    expect(classifyTrafficSource("(not set)")).toBe("unknown");
  });
});

describe("adapters", () => {
  it("proposes a mapping from header names", () => {
    const m = proposeMapping(["Date", "Pageviews", "Users", "Sessions", "Notes"]);
    expect(m.adapterId).toBe("timeseries");
    expect(m.columns.Date).toEqual({ role: "date" });
    expect(m.columns.Pageviews).toEqual({ role: "metric", metricKey: "views" });
    expect(m.columns.Users).toEqual({ role: "metric", metricKey: "unique_visitors" });
    expect(m.columns.Notes).toEqual({ role: "ignore" });
    expect(proposeMapping(["Page", "Views"]).adapterId).toBe("content_performance");
    expect(proposeMapping(["Country", "Sessions"]).adapterId).toBe("breakdown");
  });

  it("timeseries: blanks are absent, zeros stay, totals are skipped, bad rows rejected", () => {
    const headers = ["Date", "Views", "Sessions"];
    const rows = [
      ["2026-12-01", "100", "80"],
      ["2026-12-02", "", "0"],
      ["2026-12-03", "abc", "5"],
      ["Total", "100", "85"],
      ["not a date", "1", "1"],
    ];
    const mapping = proposeMapping(headers);
    const r = normalizeRows(headers, rows, mapping, { accountUrl: null });
    expect(r.setupErrors).toEqual([]);
    expect(r.rows.map((x) => x.status)).toEqual(["ACCEPTED", "ACCEPTED", "REJECTED", "SKIPPED", "REJECTED"]);
    expect(r.rows[2]!.errors[0]!.code).toBe("NUMBER_UNPARSEABLE");
    expect(r.rows[4]!.errors[0]!.code).toBe("DATE_UNPARSEABLE");
    const day2 = r.observations.filter((o) => o.periodStart === "2026-12-02");
    expect(day2.map((o) => [o.metricKey, o.value])).toEqual([["sessions", "0"]]); // views absent, not 0
  });

  it("asks the user when dates are ambiguous", () => {
    const r = normalizeRows(["Date", "Views"], [["03/04/2026", "1"]], proposeMapping(["Date", "Views"]), { accountUrl: null });
    expect(r.setupErrors.join()).toMatch(/day\/month/);
    const fixed = normalizeRows(["Date", "Views"], [["03/04/2026", "1"]], { ...proposeMapping(["Date", "Views"]), dateFormat: "DMY" }, { accountUrl: null });
    expect(fixed.observations[0]!.periodStart).toBe("2026-04-03");
  });

  it("content: one item per URL, period from the file", () => {
    const headers = ["Page", "Title", "Views"];
    const mapping = mappingSchema.parse({ ...proposeMapping(headers), periodStart: "2026-11-01", periodEnd: "2026-11-30" });
    const r = normalizeRows(headers, [["/blog/a?utm_source=x", "A <b>", "50"], ["/blog/b", "B", "20"], ["", "No key", "1"]], mapping, {
      accountUrl: "https://acme.com",
    });
    expect(r.contentItems.map((c) => c.externalKey)).toEqual(["https://acme.com/blog/a", "https://acme.com/blog/b"]);
    expect(r.observations[0]).toMatchObject({ grain: "MONTH", contentExternalKey: "https://acme.com/blog/a" });
    expect(r.rows[2]!.errors[0]!.code).toBe("CONTENT_KEY_MISSING");
  });

  it("breakdown: traffic source classified, raw label kept; geography as reported", () => {
    const headers = ["Session source / medium", "Sessions"];
    const mapping = mappingSchema.parse({ ...proposeMapping(headers), periodStart: "2026-12-01", periodEnd: "2026-12-07" });
    const r = normalizeRows(headers, [["google / organic", "60"]], mapping, { accountUrl: null });
    expect(r.observations[0]).toMatchObject({ trafficSourceKey: "organic_search", sourceLabel: "google / organic", grain: "WEEK" });

    const geoHeaders = ["Country", "City", "Users"];
    const geo = mappingSchema.parse({
      ...proposeMapping(geoHeaders),
      columns: { Country: { role: "country" }, City: { role: "city" }, Users: { role: "metric", metricKey: "sessions" } },
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
    });
    const g = normalizeRows(geoHeaders, [["Pakistan", "Lahore", "10"], ["Narnia", "X", "1"]], geo, { accountUrl: null });
    expect(g.observations[0]).toMatchObject({ geoCountry: "PK", geoRegion: null, geoCity: "Lahore" });
    expect(g.rows[1]!.errors[0]!.code).toBe("COUNTRY_UNKNOWN");
  });

  it("detects in-file duplicates and resolves them only on request", () => {
    const headers = ["Date", "Views"];
    const rows = [
      ["2026-12-01", "10"],
      ["2026-12-01", "12"],
    ];
    const blocked = normalizeRows(headers, rows, proposeMapping(headers), { accountUrl: null });
    expect(blocked.inFileDuplicateKeys).toBe(1);
    expect(blocked.observations).toHaveLength(2);
    const last = normalizeRows(headers, rows, { ...proposeMapping(headers), inFileDuplicates: "keep_last" }, { accountUrl: null });
    expect(last.observations.map((o) => o.value)).toEqual(["12"]);
    const none = normalizeRows(headers, rows, { ...proposeMapping(headers), inFileDuplicates: "exclude" }, { accountUrl: null });
    expect(none.observations).toHaveLength(0);
  });

  it("requires a currency for revenue and a metric mapping", () => {
    const headers = ["Date", "Revenue"];
    expect(normalizeRows(headers, [["2026-12-01", "5"]], proposeMapping(headers), { accountUrl: null }).setupErrors.join()).toMatch(/currency/);
    const noMetric = normalizeRows(["Date"], [["2026-12-01"]], proposeMapping(["Date"]), { accountUrl: null });
    expect(noMetric.setupErrors.join()).toMatch(/at least one/);
  });

  it("natural keys differ by every dimension", () => {
    const o = { metricKey: "views", periodStart: "a", periodEnd: "a", contentExternalKey: null, trafficSourceKey: null, sourceLabel: null, geoCountry: null, geoRegion: null, geoCity: null };
    expect(naturalKey(o)).not.toBe(naturalKey({ ...o, geoCountry: "PK" }));
  });
});
