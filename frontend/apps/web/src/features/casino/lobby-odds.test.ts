import { describe, expect, it } from "vitest";

import { joined } from "../receipt/receipt";
import { GAME_SLUGS, type GameSlug } from "./games";
import { formatWinChance, topMultiplier, winChanceRange } from "./lobby-odds";

const printed = (slug: GameSlug, houseEdgeBps = 200) => {
  const { value, fixed } = topMultiplier(slug, houseEdgeBps);
  return `${fixed ? "" : "up to "}${joined(value)}×`;
};

describe("topMultiplier", () => {
  it("prints each game's top multiplier after a 2% house edge, rounded down", () => {
    expect(Object.fromEntries(GAME_SLUGS.map((slug) => [slug, printed(slug)]))).toEqual({
      "coin-toss": "1.96×",
      dice: "up to 49×",
      roulette: "up to 36.26×",
      baccarat: "up to 10.26×",
      "sic-bo": "up to 211.68×",
      slots: "up to 62.72×",
      plinko: "up to 24.12×",
      keno: "up to 490.49×"
    });
  });

  it("follows the house edge", () => {
    expect(printed("coin-toss", 0)).toBe("2×");
    expect(printed("dice", 100)).toBe("up to 49.5×");
  });
});

describe("winChanceRange", () => {
  it("gives each game the lowest and highest win chance its room offers", () => {
    const chances = (slug: GameSlug) =>
      winChanceRange(slug, 200).map((chance) => formatWinChance(chance, "en"));
    expect(Object.fromEntries(GAME_SLUGS.map((slug) => [slug, chances(slug)]))).toEqual({
      "coin-toss": ["50%", "50%"],
      dice: ["2%", "97%"],
      roulette: ["2.7%", "97.3%"],
      baccarat: ["9.5%", "45.8%"],
      "sic-bo": ["0.46%", "48.6%"],
      slots: ["34.4%", "34.4%"],
      plinko: ["28.9%", "28.9%"],
      keno: ["9.5%", "33.3%"]
    });
  });

  it("counts a keno win as a payout above the stake after the house edge", () => {
    // One pick that hits pays 1.5× gross: above the stake at a 2% edge (1001 of 3003 draws hit
    // it), not at a 40% one.
    expect(winChanceRange("keno", 200)[1]).toBeCloseTo((1001 / 3003) * 100, 6);
    expect(winChanceRange("keno", 4000)[1]).toBeLessThan(winChanceRange("keno", 200)[1]);
  });

  it("formats in the reader's locale", () => {
    expect(formatWinChance(100 / 37, "pt-BR")).toBe("2,7%");
    expect(formatWinChance(100 / 37, "tr")).toBe("%2,7");
  });
});
