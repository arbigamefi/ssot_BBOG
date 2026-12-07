import { describe, expect, it } from "vitest";
import { MAX_TREE_CAPITAL } from "@ssot/ssot/domain";

import { canHoldBet, maxStakePerRound, maxTotalStake } from "./pool-limits";

const pool = { G: 1_000_000_000n, R: 0n, riskReserveBps: 1000 };
const ratio = (numerator: bigint, denominator = 1n) => ({ numerator, denominator });
const coin = ratio(2n);

/** The Bank's own check, written out. */
const holds = (stake: bigint, p: bigint, q: bigint, G: bigint, R: bigint, bps: number) =>
  G + stake - R - (stake * p) / q >= ((G + stake) * BigInt(bps)) / 10_000n;

describe("maxTotalStake", () => {
  it.each([
    [2n, 1n],
    [100n, 99n],
    [100n, 3n],
    [37n, 18n],
    [37n, 36n],
    [21813n, 10000n]
  ])("finds the last base unit at %s/%s, both Solidity floors included", (p, q) => {
    const max = maxTotalStake(pool, ratio(p, q));
    expect(holds(max, p, q, pool.G, pool.R, 1000)).toBe(true);
    expect(holds(max + 1n, p, q, pool.G, pool.R, 1000)).toBe(false);
  });

  it("matches trying every stake on small balances", () => {
    for (const G of [1n, 7n, 31n])
      for (const R of [0n, G / 2n, G])
        for (const riskReserveBps of [0, 1000, 6000, 10000])
          for (const odds of [coin, ratio(37n, 18n), ratio(100n, 99n)]) {
            const { numerator: p, denominator: q } = odds;
            let most = 0n;
            for (let stake = 1n; stake <= G * 100n + 100n; stake++)
              if (holds(stake, p, q, G, R, riskReserveBps)) most = stake;
            expect(maxTotalStake({ G, R, riskReserveBps }, odds)).toBe(most);
          }
  });

  it("keeps the share the pool never risks, and falls with a withdrawal", () => {
    expect(maxTotalStake({ ...pool, riskReserveBps: 6000 }, coin)).toBe(250_000_000n);
    expect(maxTotalStake({ ...pool, G: 50_000_000n }, coin)).toBe(40_909_091n);
  });

  it("stops at the most capital a pool's tree can hold", () => {
    const full = { G: MAX_TREE_CAPITAL - 10n, R: 0n, riskReserveBps: 0 };
    expect(maxTotalStake(full, coin)).toBe(10n);
    expect(canHoldBet(full, 11n, 22n)).toBe(false);
  });
});

describe("maxStakePerRound", () => {
  it("shares the pool's limit among the rounds", () => {
    expect(maxStakePerRound(pool, coin, 25)).toBe(32_727_272n);
    expect(maxStakePerRound(pool, ratio(100n, 99n), 1)).toBe(8_174_311_939n);
    const each = maxStakePerRound(pool, ratio(100n, 99n), 25)!;
    expect(holds(each * 25n, 100n, 99n, pool.G, 0n, 1000)).toBe(true);
    expect(holds((each + 1n) * 25n, 100n, 99n, pool.G, 0n, 1000)).toBe(false);
  });

  it("is unknown without a pool or a bet", () => {
    expect(maxStakePerRound(null, coin, 1)).toBeUndefined();
    expect(maxStakePerRound(pool, undefined, 1)).toBeUndefined();
  });
});
