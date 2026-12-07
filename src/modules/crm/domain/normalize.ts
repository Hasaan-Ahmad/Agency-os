// CRM normalization rules (Architecture §13.1). Pure functions.
import { domainToASCII } from "node:url";

/** Emails are lowercased and trimmed. */
export function normalizeEmail(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase();
  return v ? v : null;
}

/**
 * Domains: lowercased, scheme/path/port removed, leading "www." stripped,
 * IDNs converted to punycode. Returns null when nothing usable remains.
 */
export function normalizeDomain(value: string | null | undefined): string | null {
  let v = value?.trim().toLowerCase();
  if (!v) return null;
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  v = v.split(/[/?#]/)[0] ?? "";
  v = v.replace(/:\d+$/, "").replace(/^www\./, "").replace(/\.$/, "");
  if (!v) return null;
  const ascii = domainToASCII(v);
  if (!ascii || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(ascii)) return null;
  return ascii;
}

/** The domain part of an email, for matching a lead to an existing company. */
export function emailDomain(email: string | null | undefined): string | null {
  const at = email?.lastIndexOf("@") ?? -1;
  return at > 0 ? normalizeDomain(email!.slice(at + 1)) : null;
}

const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "gmx.com", "mail.com"]);

/** Free-mail domains never identify a company. */
export function isFreeMailDomain(domain: string | null): boolean {
  return domain !== null && FREE_MAIL.has(domain);
}

export function contactName(c: { firstName: string; lastName?: string | null }): string {
  return [c.firstName, c.lastName].filter(Boolean).join(" ");
}

/** Split "Jane van Dyke" → first "Jane", last "van Dyke". */
export function splitFullName(full: string): { firstName: string; lastName: string | null } {
  const parts = full.trim().split(/\s+/);
  const firstName = parts.shift() ?? "";
  return { firstName, lastName: parts.length ? parts.join(" ") : null };
}
