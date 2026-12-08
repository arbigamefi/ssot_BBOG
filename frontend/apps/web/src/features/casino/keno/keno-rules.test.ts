import { describe, expect, it } from "vitest";

import { KENO_FACTORS } from "@ssot/ssot/payout-factors";

import {
  bestHits,
  hitMultiplier,
  hitOdds,
  kenoChance,
  kenoPayout,
  OUTCOMES,
  paysMore,
  quickPick,
  ways
} from "./keno-rules";

const text = ({ whole, fraction }: { whole: string; fraction: string }) => `${whole}.${fraction}`;

describe("the keno model", () => {
  it("counts every draw once for every number of picks", () => {
    expect(OUTCOMES).toBe(3003);
    for (let picked = 1; picked <= 5; picked++) {
      let total = 0;
      for (let hits = 0; hits <= picked; hits++) total += ways(picked, hits);
      expect(total).toBe(3003);
    }
  });

  it("is fair before the house edge, as the contract's table is", () => {
    for (let picked = 1; picked <= 5; picked++) {
      let expected = 0;
      for (let hits = 0; hits <= picked; hits++)
        expected += ways(picked, hits) * KENO_FACTORS[picked]![hits]!;
      expect(expected / 3003 / 10_000).toBeCloseTo(1, 2);
    }
  });

  it("pays floor(stake × gain / 10000), less the house edge on it", () => {
    expect(kenoPayout(1_000_000n, 3, 3, 0)).toBe(11_375_000n);
    expect(kenoPayout(1_000_000n, 3, 3, 200)).toBe(11_147_500n);
    expect(kenoPayout(3n, 5, 1, 0)).toBe(1n);
    expect(kenoPayout(10_000n, 5, 0, 200)).toBe(19_464n);
    expect(text(hitMultiplier(3, 3, 200))).toBe("11.14");
    expect(text(hitMultiplier(5, 1, 200))).toBe("0.46");
  });

  it("counts a net win only when more than the stake comes back", () => {
    expect(paysMore(3, 1, 200)).toBe(false);
    expect(paysMore(3, 2, 200)).toBe(true);
    expect(paysMore(5, 0, 200)).toBe(true);
    expect(kenoChance(3, 200)).toBe("24.2");
    expect(kenoChance(0, 200)).toBe("0.0");
  });

  it("quick picks as many other numbers as are picked, or five", () => {
    for (let i = 0; i < 200; i++) {
      for (const picks of [[], [8], [2, 9, 15], [1, 2, 3, 4, 5]]) {
        const next = quickPick(picks);
        expect(new Set(next).size).toBe(picks.length || 5);
        expect(next.every((n) => Number.isInteger(n) && n >= 1 && n <= 15)).toBe(true);
        expect(next).toEqual([...next].sort((a, b) => a - b));
        expect(next).not.toEqual(picks);
      }
    }
  });

  it("gives the odds of each number of hits", () => {
    expect(hitOdds(3, 0)).toEqual({ kind: "percent", value: "26.4" });
    expect(hitOdds(5, 5)).toEqual({ kind: "oneIn", value: 3003 });
    expect(bestHits(3, [1, 3, 0])).toBe(3);
  });
});
