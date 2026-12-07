import { MAX_TREE_CAPITAL } from "@ssot/ssot/domain";

import type { Ratio } from "../payout";

/** A pool's money: all of it, what open bets already hold, and the share it never risks. */
export type PoolMoney = { G: bigint; R: bigint; riskReserveBps: number };

/** Whether the Bank would take the bet: the stake comes in, and the most it can pay is set aside. */
export function canHoldBet(pool: PoolMoney, stake: bigint, payout: bigint) {
  const total = pool.G + stake;
  const held = pool.R + payout;
  if (stake < 0n || total > MAX_TREE_CAPITAL || payout < stake || total < held) return false;
  return total - held >= (total * BigInt(pool.riskReserveBps)) / 10_000n;
}

/** The largest stake the Bank takes at these odds, to the base unit. */
export function maxTotalStake(pool: PoolMoney, { numerator, denominator }: Ratio) {
  if (pool.G >= MAX_TREE_CAPITAL) return 0n;
  let low = 0n;
  let high = MAX_TREE_CAPITAL - pool.G;
  // A payout is never below its stake, so a larger stake never leaves the pool more room.
  while (low < high) {
    const mid = (low + high + 1n) / 2n;
    if (canHoldBet(pool, mid, (mid * numerator) / denominator)) low = mid;
    else high = mid - 1n;
  }
  return low;
}

/** The largest stake a round, unknown until the pool is read and the bet has odds. */
export function maxStakePerRound(
  pool: PoolMoney | null,
  maxPayout: Ratio | undefined,
  rounds: number
) {
  if (!pool || !maxPayout || maxPayout.numerator < maxPayout.denominator) return undefined;
  return maxTotalStake(pool, maxPayout) / BigInt(Math.max(1, rounds));
}
