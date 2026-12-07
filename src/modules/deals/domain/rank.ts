// Board ordering with fractional index keys (Architecture §13.2).
// Moving a card writes only that card's key, computed between its neighbours.
// Keys use base-62 digits in ASCII order (compared with collation "C") and never
// end in "0", so a key strictly between any two distinct keys always exists.

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

/** Above this length the column should be rebalanced (board.rebalance). */
export const RANK_REBALANCE_LENGTH = 24;

export class RankError extends Error {}

function assertKey(key: string) {
  if (key === "" || /[^0-9A-Za-z]/.test(key) || key.endsWith("0")) throw new RankError(`Invalid rank key: "${key}"`);
}

/** Key strictly between a and b ("" = start of column, null = end of column). */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? "0") === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const digitA = a ? DIGITS.indexOf(a[0]!) : 0;
  const digitB = b !== null ? DIGITS.indexOf(b[0]!) : BASE;
  if (digitB - digitA > 1) return DIGITS[Math.round((digitA + digitB) / 2)]!;
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS[digitA]! + midpoint(a.slice(1), null);
}

/**
 * Rank for a card placed after `before` and before `after` (either may be null).
 * Throws RankError when before >= after (equal keys from concurrent moves);
 * callers then rebalance the column.
 */
export function rankBetween(before: string | null, after: string | null): string {
  if (before !== null) assertKey(before);
  if (after !== null) assertKey(after);
  if (before !== null && after !== null && before >= after) {
    throw new RankError("Neighbour keys are not in order");
  }
  return midpoint(before ?? "", after);
}

/** n evenly spaced keys, used to rebalance a column. */
export function evenlySpacedRanks(n: number): string[] {
  const width = Math.max(2, Math.ceil(Math.log(n + 2) / Math.log(BASE)) + 1);
  const space = BASE ** width;
  const keys: string[] = [];
  let previous = "";
  for (let i = 1; i <= n; i++) {
    let value = Math.floor((i * space) / (n + 1));
    let key = "";
    for (let d = 0; d < width; d++) {
      key = DIGITS[value % BASE]! + key;
      value = Math.floor(value / BASE);
    }
    key = key.replace(/0+$/, "");
    if (key <= previous) key = rankBetween(previous || null, null);
    keys.push(key);
    previous = key;
  }
  return keys;
}
