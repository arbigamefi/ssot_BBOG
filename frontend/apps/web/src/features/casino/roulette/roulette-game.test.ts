import { decodeRouletteParams } from "@ssot/ssot/encoding";
import { describe, expect, it } from "vitest";

import { roulette } from "./roulette-game";
import { coveredNumbers } from "./roulette-rules";

const sent = (...spots: string[]) => decodeRouletteParams(roulette.encode(spots));
const maskOf = (numbers: readonly number[]) =>
  numbers.reduce((mask, n) => mask | (1n << BigInt(n)), 0n);

describe("a roulette bet on chain", () => {
  it("sends one chip as its spot's kind", () => {
    expect(sent("RED")).toEqual({ kind: "red" });
    expect(sent("1-18")).toEqual({ kind: "low" });
    expect(sent("2nd 12")).toEqual({ kind: "dozen", dozen: 2 });
    expect(sent("col3")).toEqual({ kind: "column", column: 3 });
    expect(sent("17")).toEqual({ kind: "straight", number: 17 });
    expect(sent("0")).toEqual({ kind: "straight", number: 0 });
  });

  it("sends several chips as the numbers they cover, each once, in any order", () => {
    expect(sent("3", "6", "9")).toEqual({ kind: "bitmask", mask: maskOf([3, 6, 9]) });
    const reds = coveredNumbers(["RED"]);
    expect(sent("0", "RED", "1")).toEqual({ kind: "bitmask", mask: maskOf([0, ...reds]) });
    // 18 odds and 18 blacks, eight of them both.
    expect(coveredNumbers(["ODD", "BLACK"])).toHaveLength(28);
    expect(sent("ODD", "BLACK")).toEqual(sent("BLACK", "ODD"));
  });

  it("needs some numbers, but not all of them", () => {
    expect(roulette.missing?.([])).toBe("empty");
    expect(roulette.missing?.(["0", "RED", "BLACK"])).toBe("all");
    expect(roulette.missing?.(["RED", "BLACK"])).toBeUndefined();
    expect(roulette.maxPayout([])).toBeUndefined();
    expect(roulette.maxPayout(["1st 12"])).toEqual({ numerator: 37n, denominator: 12n });
  });
});
