import { describe, expect, it } from "vitest";
import type { BetRow } from "@ssot/bet-index/types";

import { BET_FILTERS, betLine, inBetFilter, isOpenBet } from "./bet-line";

const GAME_ID = `0x${"1".repeat(64)}`;
const ASSET = "0x00000000000000000000000000000000000000Aa";
const HUB = "0x00000000000000000000000000000000000000bb";
const release = {
  assets: [{ address: ASSET, symbol: "USDC", decimals: 6 }],
  gamesMeta: [{ gameId: GAME_ID, slug: "dice", label: "Dice" }]
} as any;

function row(overrides: Partial<BetRow> = {}) {
  return {
    id: "84532:42",
    chainId: 84532,
    gameHub: HUB,
    betId: "42",
    state: "finalized",
    gameId: GAME_ID,
    asset: ASSET.toLowerCase(),
    stake: "1000000",
    payout: "1960000",
    refundAmount: "0",
    placedAt: 1_000,
    updatedAt: 2_000,
    ...overrides
  } as BetRow;
}

describe("betLine", () => {
  it("names the game and the asset, and nets the stake out of the payout", () => {
    expect(betLine(row(), release)).toMatchObject({
      game: { slug: "dice", label: "Dice" },
      status: "won",
      symbol: "USDC",
      decimals: 6,
      stake: 1_000_000n,
      net: 960_000n,
      at: 1_000
    });
  });

  it("reads a refund and a void as a returned stake, never a loss", () => {
    for (const state of ["refunded", "voided"] as const) {
      const line = betLine(row({ state, payout: "0", refundAmount: "1000000" }), release);
      expect(line.status).toBe(state);
      expect(line.net).toBe(0n);
      expect(BET_FILTERS.filter((filter) => inBetFilter(line, filter))).toEqual([
        "all",
        "returned"
      ]);
    }
  });

  it("calls a finished bet neither won nor lost until its amounts are known", () => {
    const line = betLine(row({ payout: undefined }), release);
    expect(line.status).toBe("settled");
    expect(line.net).toBeUndefined();
    expect(BET_FILTERS.filter((filter) => inBetFilter(line, filter))).toEqual(["all"]);
  });

  it("tells a loss from breaking even", () => {
    expect(betLine(row({ payout: "0" }), release).status).toBe("lost");
    expect(betLine(row({ payout: "1000000" }), release).status).toBe("even");
  });

  it("opens the receipt of a finished bet and the page of an open one", () => {
    expect(betLine(row(), release).href).toContain("/casino/receipt/84532/42");
    const open = betLine(row({ state: "placed", payout: undefined }), release);
    expect(isOpenBet(open)).toBe(true);
    expect(open.href).toBe("/portfolio/activity/42?chainId=84532");
  });
});
