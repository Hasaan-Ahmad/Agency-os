// Display helpers. Formatting only; values stay decimal strings.
import { getCurrency } from "@/shared/currencies";
import { Badge } from "./ui/primitives";

export function formatAmount(amount: string, currency: string, locale = "en-US"): string {
  let minorUnits = 2;
  try {
    minorUnits = getCurrency(currency).minorUnits;
  } catch {
    // unknown code: default to 2
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "code",
      minimumFractionDigits: 0,
      maximumFractionDigits: minorUnits,
    }).format(amount as unknown as number);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function Money({ amount, currency, className }: { amount: string; currency: string; className?: string }) {
  return <span className={`tabular ${className ?? ""}`}>{formatAmount(amount, currency)}</span>;
}

/** Amounts in several currencies are listed, never added (§13.3). */
export function MoneyList({ items, empty = "—" }: { items: { currency: string; amount: string }[]; empty?: string }) {
  if (items.length === 0) return <span className="text-muted">{empty}</span>;
  return (
    <span className="flex flex-col">
      {items.map((m) => (
        <Money key={m.currency} amount={m.amount} currency={m.currency} />
      ))}
    </span>
  );
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const iso = typeof value === "string" ? value : value.toISOString();
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatDateTime(value: Date | null | undefined, timeZone: string): string {
  if (!value) return "—";
  return value.toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function personName(p: { firstName: string; lastName?: string | null } | null | undefined): string {
  if (!p) return "—";
  return [p.firstName, p.lastName].filter(Boolean).join(" ");
}

export function formatNumber(value: string | null, unit: string, currency?: string | null): string {
  if (value === null) return "—";
  const n = Number(value);
  if (unit === "SECONDS") {
    const s = Math.round(n);
    return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  }
  if (unit === "CURRENCY" && currency) return formatAmount(value, currency);
  if (unit === "PERCENT" || unit === "RATIO") return `${(unit === "RATIO" ? n * 100 : n).toFixed(1)}%`;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
}

const DEAL_TONE = { OPEN: "info", WON: "positive", LOST: "neutral" } as const;
export function DealStatusBadge({ status }: { status: "OPEN" | "WON" | "LOST" }) {
  return <Badge tone={DEAL_TONE[status]}>{status === "OPEN" ? "Open" : status === "WON" ? "Won" : "Lost"}</Badge>;
}

const LEAD_TONE = { NEW: "accent", WORKING: "info", CONVERTED: "positive", DISQUALIFIED: "neutral" } as const;
export function LeadStatusBadge({ status }: { status: keyof typeof LEAD_TONE }) {
  return <Badge tone={LEAD_TONE[status]}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

export const LEAD_SOURCE_LABEL: Record<string, string> = {
  WEBSITE_FORM: "Website form",
  REFERRAL: "Referral",
  SOCIAL: "Social",
  EVENT: "Event",
  IMPORT: "Import",
  MANUAL: "Manual",
  OTHER: "Other",
};
