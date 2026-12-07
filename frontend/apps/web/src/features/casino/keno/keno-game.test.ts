import { decodeKenoParams } from "@ssot/ssot/encoding";
import { describe, expect, it } from "vitest";

import { keno } from "./keno-game";

describe("a keno bet on chain", () => {
  it("sends the picks as a mask, number 1 in its lowest bit", () => {
    expect(decodeKenoParams(keno.encode([1, 3, 15]))).toEqual({ mask: (1n << 14n) | 0b101n });
  });

  it("needs a number", () => {
    expect(keno.missing?.([])).toBe("empty");
    expect(keno.missing?.([7])).toBeUndefined();
    expect(keno.maxPayout([])).toBeUndefined();
  });
});
