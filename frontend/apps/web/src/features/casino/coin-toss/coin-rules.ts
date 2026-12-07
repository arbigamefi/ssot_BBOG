import { lessHouseEdge, multiplier, type LobbyOdds } from "../payout";

// Coin toss as CoinTossModule plays it: you call heads or tails, and a match pays twice the stake.

export type CoinSide = "HEADS" | "TAILS";
export const SIDES: readonly CoinSide[] = ["HEADS", "TAILS"];

/** The win chance of a call, in percent to one decimal: the coin is fair. */
export const COIN_CHANCE = "50.0";

export function coinPayout(perRound: bigint, houseEdgeBps: number) {
  return lessHouseEdge(2n * perRound, houseEdgeBps);
}

export function matchMultiplier(houseEdgeBps: number) {
  return multiplier((stake) => coinPayout(stake, houseEdgeBps));
}

/** The side as a word key: "heads" or "tails". */
export const sideKey = (side: CoinSide) => (side === "TAILS" ? "tails" : "heads");

export const coinOdds: LobbyOdds = {
  top: { numerator: 2n, denominator: 1n },
  chances: () => [50]
};
