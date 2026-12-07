import { describe, expect, it } from "vitest";

import { outsideBet } from "./outside-bet";
import { ROULETTE_SPOTS } from "./roulette-model";

describe("outsideBet", () => {
  it("names every outside spot of the layout by its numbers", () => {
    const outside = ROULETTE_SPOTS.filter((spot) => spot.kind !== "number");
    expect(outside).toHaveLength(12);
    for (const spot of outside) expect(outsideBet(spot.numbers)).toEqual(spot.name);
  });

  it("names nothing else", () => {
    expect(outsideBet([])).toBeUndefined();
    expect(outsideBet([17])).toBeUndefined();
    const low = Array.from({ length: 18 }, (_, i) => i + 1);
    expect(outsideBet([0, ...low])).toBeUndefined();
    expect(outsideBet(low.slice(1))).toBeUndefined();
  });
});
