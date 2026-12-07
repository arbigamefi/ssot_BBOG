import { describe, expect, it } from "vitest";

import { splitHouseEdge } from "./house-edge";

const RATES = { playerBps: 1_000, referrerBps: 2_000, secondReferrerBps: 500 };

describe("splitHouseEdge", () => {
  it("divides a 2% edge on 100 USDC between the pool, the rewards and the operator", () => {
    expect(splitHouseEdge(100_000_000n, 200, RATES)).toEqual({
      edge: 2_000_000n,
      pool: 1_000_000n,
      player: 200_000n,
      referrer: 500_000n,
      operator: 300_000n
    });
  });

  it("gives the pool the odd unit, and the operator what rewards round down", () => {
    const { edge, pool, player, referrer, operator } = splitHouseEdge(150_050n, 200, RATES);
    expect([edge, pool]).toEqual([3_001n, 1_501n]);
    expect(player! + referrer! + operator!).toBe(1_500n);
  });

  it("invents no rewards while the rates are unread", () => {
    expect(splitHouseEdge(100_000_000n, 200)).toEqual({
      edge: 2_000_000n,
      pool: 1_000_000n,
      player: undefined,
      referrer: undefined,
      operator: undefined
    });
  });
});
