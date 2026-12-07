// File decoding, CSV structure detection and value parsing (Architecture §17.4). Pure.
// Every cell is treated as an untrusted string; nothing is evaluated.
import { parse as parseCsv } from "csv-parse/sync";

export const MAX_ROWS = 50_000;
export const MAX_COLUMNS = 200;

export class FileFormatError extends Error {}

/** UTF-8 (with or without BOM), UTF-16 by BOM, Windows-1252 fallback. */
export function decodeText(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(bytes.subarray(3)), encoding: "utf-8-bom" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252" };
  }
}

/** Rejects binary files and spreadsheets saved in unsupported formats. */
export function assertTextFile(bytes: Uint8Array): void {
  const head = bytes.subarray(0, 8);
  if (head[0] === 0x50 && head[1] === 0x4b) {
    throw new FileFormatError("This looks like an Excel (.xlsx) or other zipped file. Export it as CSV and upload that instead.");
  }
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new FileFormatError("Old Excel (.xls) files are not supported. Save the sheet as CSV.");
  const sample = bytes.subarray(0, 4096);
  const isUtf16 = (sample[0] === 0xff && sample[1] === 0xfe) || (sample[0] === 0xfe && sample[1] === 0xff);
  if (!isUtf16 && sample.includes(0)) throw new FileFormatError("The file is not a text (CSV) file.");
}

const DELIMITERS = [",", ";", "\t", "|"] as const;

export function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ",";
  let bestScore = -1;
  for (const d of DELIMITERS) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;
    const mode = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)] ?? 0;
    const consistent = counts.filter((c) => c === mode).length;
    const score = mode > 0 ? consistent * 1000 + mode : 0;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

export type Structure = {
  encoding: string;
  delimiter: string;
  headerRow: number;
  headers: string[];
  rows: string[][];
};

/** Parses CSV/TSV text into headers and string rows. */
export function parseTable(bytes: Uint8Array, opts: { headerRow?: number } = {}): Structure {
  assertTextFile(bytes);
  const { text, encoding } = decodeText(bytes);
  const delimiter = detectDelimiter(text);
  let records: string[][];
  try {
    records = parseCsv(text, {
      delimiter,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      bom: true,
      trim: false,
    }) as string[][];
  } catch (error) {
    throw new FileFormatError(`The file could not be read as CSV: ${(error as Error).message.slice(0, 200)}`);
  }
  // Header = first row with at least two non-empty cells unless chosen explicitly.
  const headerRow = opts.headerRow ?? Math.max(0, records.findIndex((r) => r.filter((c) => c.trim()).length >= 2));
  const headerCells = records[headerRow];
  if (!headerCells) throw new FileFormatError("The file has no rows.");
  if (headerCells.length > MAX_COLUMNS) throw new FileFormatError(`Too many columns (more than ${MAX_COLUMNS}).`);
  const headers = uniqueHeaders(headerCells.map((h) => h.trim()));
  const rows = records.slice(headerRow + 1).filter((r) => r.some((c) => c.trim()));
  if (rows.length === 0) throw new FileFormatError("The file has a header but no data rows.");
  if (rows.length > MAX_ROWS) throw new FileFormatError(`Too many rows (${rows.length}). The limit is ${MAX_ROWS}; split the file.`);
  return { encoding, delimiter, headerRow, headers, rows };
}

function uniqueHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h, i) => {
    const base = h || `Column ${i + 1}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base} (${n + 1})`;
  });
}

export function headerSignature(headers: string[]): string {
  return headers.map((h) => h.trim().toLowerCase()).join("|");
}

// ─── Values ────────────────────────────────────────────────────────────────

export const DEFAULT_MISSING_TOKENS = ["", "-", "--", "n/a", "na", "null", "none", "(not set)"];

export function isMissing(raw: string | undefined, tokens: string[] = DEFAULT_MISSING_TOKENS): boolean {
  return raw === undefined || tokens.includes(raw.trim().toLowerCase());
}

export type NumberResult = { ok: true; value: string } | { ok: false; code: "NUMBER_UNPARSEABLE" | "PERCENT_NOT_ALLOWED" };

/**
 * Parses "1,234.5", "1.234,5", "1 234", "12.5" into a plain decimal string.
 * Thousands suffixes (1.2K) are refused: they lose precision (§17.4).
 */
export function parseNumber(raw: string, opts: { allowDuration?: boolean } = {}): NumberResult {
  let s = raw.trim().replace(/[  \s]/g, "");
  if (opts.allowDuration && /^\d{1,3}(:\d{2}){1,2}$/.test(s)) {
    const parts = s.split(":").map(Number);
    const seconds = parts.length === 3 ? parts[0]! * 3600 + parts[1]! * 60 + parts[2]! : parts[0]! * 60 + parts[1]!;
    return { ok: true, value: String(seconds) };
  }
  if (s.endsWith("%")) return { ok: false, code: "PERCENT_NOT_ALLOWED" };
  s = s.replace(/^[$€£¥₹₨]|[$€£¥₹₨]$/g, "");
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/^[(-]|\)$/g, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // Whichever separator comes last is the decimal separator.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    const groups = s.split(",");
    // "1,234" or "1,234,567" = thousands; "12,5" = decimal comma.
    s = groups.length > 2 || groups[1]?.length === 3 ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, code: "NUMBER_UNPARSEABLE" };
  const normalized = s.replace(/^0+(?=\d)/, "");
  return { ok: true, value: negative && normalized !== "0" ? `-${normalized}` : normalized };
}

export type DateFormat = "YMD" | "DMY" | "MDY";
export type ParsedDate = { start: string; end: string; grain: "DAY" | "MONTH" };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return check.toISOString().slice(0, 10) === iso ? iso : null;
}

function lastDayOfMonth(y: number, m: number): string {
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Splits "12/01/2026" into numeric parts when the value is a slash/dot/dash date with day and month. */
function dmParts(raw: string): [number, number, number] | null {
  const m = raw.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Infers the date format from all values. "ambiguous" means the user must choose (DATE_AMBIGUOUS). */
export function inferDateFormat(values: string[]): DateFormat | "ambiguous" | null {
  let sawDayMonth = false;
  let dmy = false;
  let mdy = false;
  for (const v of values) {
    const p = dmParts(v);
    if (!p) continue;
    sawDayMonth = true;
    if (p[0] > 12) dmy = true;
    if (p[1] > 12) mdy = true;
  }
  if (!sawDayMonth) return values.some((v) => parseDate(v, "YMD")) ? "YMD" : null;
  if (dmy && !mdy) return "DMY";
  if (mdy && !dmy) return "MDY";
  return "ambiguous";
}

/** Parses a date or a month ("2026-11", "Nov 2026") into a period. */
export function parseDate(raw: string, format: DateFormat): ParsedDate | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) {
    const iso = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
    return iso ? { start: iso, end: iso, grain: "DAY" } : null;
  }
  const p = dmParts(s);
  if (p) {
    if (format === "YMD") return null;
    const [a, b, y] = p;
    const iso = format === "DMY" ? validDate(y, b, a) : validDate(y, a, b);
    return iso ? { start: iso, end: iso, grain: "DAY" } : null;
  }
  m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const start = validDate(y, mo, 1);
    return start ? { start, end: lastDayOfMonth(y, mo), grain: "MONTH" } : null;
  }
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{4})$/);
  if (m) {
    const mo = MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1;
    const y = Number(m[2]);
    const start = mo > 0 ? validDate(y, mo, 1) : null;
    return start ? { start, end: lastDayOfMonth(y, mo), grain: "MONTH" } : null;
  }
  // "Dec 1, 2026" / "1 Dec 2026"
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/) ?? null;
  if (m) {
    const mo = MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1;
    const iso = mo > 0 ? validDate(Number(m[3]), mo, Number(m[2])) : null;
    return iso ? { start: iso, end: iso, grain: "DAY" } : null;
  }
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
  if (m) {
    const mo = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1;
    const iso = mo > 0 ? validDate(Number(m[3]), mo, Number(m[1])) : null;
    return iso ? { start: iso, end: iso, grain: "DAY" } : null;
  }
  return null;
}

// ─── Countries (ISO 3166-1 alpha-2 via Intl, no data file needed) ───────────

let countryIndex: Map<string, string> | null = null;
const ALIASES: Record<string, string> = {
  usa: "US",
  "united states of america": "US",
  us: "US",
  uk: "GB",
  "great britain": "GB",
  england: "GB",
  uae: "AE",
  "south korea": "KR",
  "north korea": "KP",
  russia: "RU",
  "czech republic": "CZ",
  vietnam: "VN",
  "ivory coast": "CI",
  turkey: "TR",
  türkiye: "TR",
};

function buildCountryIndex(): Map<string, string> {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const index = new Map<string, string>();
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      let name: string | undefined;
      try {
        name = names.of(code);
      } catch {
        name = undefined;
      }
      if (!name || name === code || code === "ZZ" || code === "EU" || code === "UN") continue;
      index.set(code.toLowerCase(), code);
      index.set(name.toLowerCase(), code);
    }
  }
  for (const [alias, code] of Object.entries(ALIASES)) index.set(alias, code);
  return index;
}

/** Country name or ISO code → ISO alpha-2, or null when unrecognized. */
export function countryCode(raw: string): string | null {
  countryIndex ??= buildCountryIndex();
  return countryIndex.get(raw.trim().toLowerCase().replace(/\s+/g, " ")) ?? null;
}

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

// ─── Content (§13.4) ───────────────────────────────────────────────────────

const TRACKING_PARAMS = /^(utm_[a-z_]+|fbclid|gclid|dclid|msclkid|igshid|mc_cid|mc_eid|_ga)$/i;

/** Canonical URL: lowercase scheme and host, no fragment or tracking params, no trailing slash. */
export function canonicalUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  let path = url.pathname.replace(/\/+$/, "");
  if (path === "") path = "";
  const query = url.searchParams.toString();
  return `${url.protocol}//${url.host.toLowerCase()}${path}${query ? `?${query}` : ""}`;
}

/** A path such as "/blog/post" from a website export, made absolute against the account URL. */
export function contentKeyFromPath(raw: string, accountUrl: string | null): string | null {
  const s = raw.trim();
  if (s.startsWith("/") && accountUrl) {
    const base = canonicalUrl(accountUrl);
    return base ? canonicalUrl(new URL(s, `${base}/`).toString()) : null;
  }
  return canonicalUrl(s);
}

export const CONTENT_TYPES = ["PAGE", "POST", "REEL", "STORY", "VIDEO", "SHORT", "CAROUSEL", "EMAIL", "PRODUCT", "OTHER"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export function contentTypeOf(raw: string | undefined, fallback: ContentType): ContentType {
  const s = raw?.trim().toLowerCase() ?? "";
  if (!s) return fallback;
  if (/reel/.test(s)) return "REEL";
  if (/stor/.test(s)) return "STORY";
  if (/short/.test(s)) return "SHORT";
  if (/carousel|album|sidecar/.test(s)) return "CAROUSEL";
  if (/video|igtv|clip/.test(s)) return "VIDEO";
  if (/email|newsletter|campaign/.test(s)) return "EMAIL";
  if (/product/.test(s)) return "PRODUCT";
  if (/page|article|blog/.test(s)) return "PAGE";
  if (/post|photo|image|status|tweet/.test(s)) return "POST";
  return "OTHER";
}
