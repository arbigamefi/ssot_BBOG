import { splitAmount, type SignedAmount } from "../receipt/receipt";

// What a winning round pays. The game's module works out a gross payout from the stake, GameHub
// takes the house edge off it, and both round down.

export type Ratio = { numerator: bigint; denominator: bigint };

/** The modules' tables hold payouts in ten-thousandths of the stake. */
export const FACTOR_ONE = 10_000;

/** A table's factor as a ratio of the stake. */
export const factorRatio = (factor: number): Ratio => ({
  numerator: BigInt(factor),
  denominator: BigInt(FACTOR_ONE)
});

export function lessHouseEdge(gross: bigint, houseEdgeBps: number) {
  return gross - (gross * BigInt(houseEdgeBps)) / 10_000n;
}

export function payoutAt(stake: bigint, { numerator, denominator }: Ratio, houseEdgeBps: number) {
  return lessHouseEdge((stake * numerator) / denominator, houseEdgeBps);
}

/** A table's factor, paid. */
export function factorPayout(stake: bigint, factor: number, houseEdgeBps: number) {
  return payoutAt(stake, factorRatio(factor), houseEdgeBps);
}

/** Any of `wins` numbers out of `numbers` pays: dice plays 100 of them, roulette 37. */
export function sharePayout(stake: bigint, numbers: number, wins: number, houseEdgeBps: number) {
  if (wins <= 0) return 0n;
  const ratio = { numerator: BigInt(numbers), denominator: BigInt(wins) };
  return payoutAt(stake, ratio, houseEdgeBps);
}

const UNIT = 1_000_000n;

/** What one unit pays, cut to two decimals: 1.96. */
export function multiplier(payout: (stake: bigint) => bigint): SignedAmount {
  return { ...splitAmount(payout(UNIT), 6, 2), sign: "" };
}

/** Whether a payout brings back more than its stake. */
export const winsNet = (payout: (stake: bigint) => bigint) => payout(UNIT) > UNIT;

/** What the lobby says of a game. */
export type LobbyOdds = {
  /** The most one unit can pay, before the house edge. */
  top: Ratio;
  /** The win chances, in percent, of the bets its room offers. */
  chances: (houseEdgeBps: number) => readonly number[];
};
