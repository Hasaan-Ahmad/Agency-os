import { describe, expect, it } from "vitest";
import { RankError, evenlySpacedRanks, rankBetween } from "./rank";

const sorted = (keys: string[]) => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

describe("fractional board ranks", () => {
  it("creates keys between neighbours", () => {
    const first = rankBetween(null, null);
    const after = rankBetween(first, null);
    const before = rankBetween(null, first);
    const middle = rankBetween(first, after);
    expect(sorted([after, middle, before, first])).toEqual([before, first, middle, after]);
  });

  it("keeps working after many inserts at the same spot", () => {
    let low = rankBetween(null, null);
    const high = rankBetween(low, null);
    for (let i = 0; i < 200; i++) {
      const k = rankBetween(low, high);
      expect(k > low && k < high).toBe(true);
      expect(k.endsWith("0")).toBe(false);
      low = k;
    }
  });

  it("inserting at the top repeatedly stays ordered", () => {
    let top = rankBetween(null, null);
    for (let i = 0; i < 100; i++) {
      const k = rankBetween(null, top);
      expect(k < top).toBe(true);
      top = k;
    }
  });

  it("rejects equal or reversed neighbours and malformed keys", () => {
    expect(() => rankBetween("V", "V")).toThrow(RankError);
    expect(() => rankBetween("k", "V")).toThrow(RankError);
    expect(() => rankBetween("V0", null)).toThrow(RankError);
  });

  it("rebalances into strictly increasing keys", () => {
    for (const n of [1, 5, 61, 500]) {
      const keys = evenlySpacedRanks(n);
      expect(keys).toHaveLength(n);
      expect(sorted(keys)).toEqual(keys);
      expect(new Set(keys).size).toBe(n);
      expect(keys.every((k) => !k.endsWith("0"))).toBe(true);
    }
  });
});
