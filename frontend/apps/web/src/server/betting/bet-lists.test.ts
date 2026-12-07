import { beforeEach, describe, expect, it, vi } from "vitest";

const HUB = "0x00000000000000000000000000000000000000Bb";
const PLAYER = "0x2222222222222222222222222222222222222222";
const index = vi.hoisted(() => ({ store: null as Record<string, unknown> | null }));
vi.mock("../bet-index-store", () => ({ getServerBetIndexStore: () => index.store }));
vi.mock("./active-game-hub", () => ({
  getActiveGameHub: (chainId: number) => (chainId === 84532 ? HUB : null)
}));

import { queryAffiliateBets, queryPlayerBets, queryRecentBets } from "./bet-lists";

const rows = [{ betId: "7" }];

describe("bet lists", () => {
  beforeEach(() => {
    index.store = null;
  });

  it("reads the active hub's recent bets once for everyone who asks within seconds", async () => {
    vi.useFakeTimers();
    const getRecentBets = vi.fn().mockResolvedValue(rows);
    index.store = { getRecentBets };
    const ask = (limit = 12) => queryRecentBets({ chainId: 84532, limit });
    expect(await ask()).toEqual({ rows });
    expect(await ask()).toEqual({ rows });
    expect(getRecentBets).toHaveBeenCalledTimes(1);
    expect(getRecentBets).toHaveBeenCalledWith({ chainId: 84532, gameHub: HUB, limit: 12 });
    await ask(20);
    expect(getRecentBets).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(8_000);
    await ask();
    expect(getRecentBets).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("reads a player's bets and an affiliate's with their totals", async () => {
    const getPlayerBets = vi.fn().mockResolvedValue(rows);
    const getAffiliateBets = vi.fn().mockResolvedValue(rows);
    const getAffiliateStats = vi
      .fn()
      .mockResolvedValue({ affiliate: PLAYER, betCount: 1, turnover: "10", payout: "9" });
    index.store = { getPlayerBets, getAffiliateBets, getAffiliateStats };
    expect(await queryPlayerBets({ chainId: 84532, limit: 5, player: PLAYER })).toEqual({ rows });
    expect(getPlayerBets).toHaveBeenCalledWith({
      chainId: 84532,
      gameHub: HUB,
      limit: 5,
      player: PLAYER
    });
    expect(await queryAffiliateBets({ affiliate: PLAYER, chainId: 84532, limit: 5 })).toEqual({
      rows,
      stats: { betCount: 1, turnover: "10" }
    });
  });

  it("fails without an index or a release, and when the index does", async () => {
    const ask = (chainId: number) => queryPlayerBets({ chainId, limit: 5, player: PLAYER });
    await expect(ask(84532)).rejects.toThrow();
    index.store = { getPlayerBets: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")) };
    await expect(ask(84532)).rejects.toThrow("ECONNREFUSED");
    await expect(ask(1)).rejects.toThrow("unavailable");
  });
});
