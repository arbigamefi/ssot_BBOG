import type { BaccaratSide } from "@ssot/ssot/encoding";

import { factorPayout, factorRatio, multiplier, type LobbyOdds } from "../payout";
import type { OutcomeOf } from "../room/outcome";

// Baccarat as BaccaratModule plays it: you back Player, Banker or Tie. Every card is drawn from an
// endless shoe: ace 1, 2 to 9 at face value, 10 and pictures 0. The deal is P, B, P, B; 8 or 9 is a
// natural; otherwise the standard third-card rule. A tie loses Player and Banker bets.

export type { BaccaratSide };
export type BaccaratOutcome = OutcomeOf<"baccarat">;
export type BaccaratHand = BaccaratOutcome["rolls"][number];

/** The three spots on the felt, left to right: Player, Tie, Banker under their hands. */
export const SPOTS: readonly BaccaratSide[] = ["player", "tie", "banker"];
/** The two hands, as the felt lays them out. */
export const HANDS = ["player", "banker"] as const;
export type HandSide = (typeof HANDS)[number];

/** What each side pays, in ten-thousandths of the stake: the module's own table. */
export const FACTORS: Record<BaccaratSide, number> = {
  player: 22414,
  banker: 21813,
  tie: 104793
};

/** In how many of the 13^6 deals each side wins. */
const DEALS = 13 ** 6;
const WINS: Record<BaccaratSide, number> = {
  player: 2_153_464,
  banker: 2_212_744,
  tie: 460_601
};
const winChance = (side: BaccaratSide) => (WINS[side] / DEALS) * 100;

/** A side's win chance in percent, to one decimal: 44.6, 45.8 or 9.5. */
export const sideChance = (side: BaccaratSide) => winChance(side).toFixed(1);

export function baccaratPayout(perRound: bigint, side: BaccaratSide, houseEdgeBps: number) {
  return factorPayout(perRound, FACTORS[side], houseEdgeBps);
}

export function sideMultiplier(side: BaccaratSide, houseEdgeBps: number) {
  return multiplier((stake) => baccaratPayout(stake, side, houseEdgeBps));
}

/** A rank's points: ace 1, 2 to 9 at face value, 10 and pictures 0. */
export const points = (rank: number) => (rank <= 8 ? rank + 1 : 0);

/** A hand's total: the last digit of its points. */
export const handTotal = (ranks: readonly number[]) =>
  ranks.reduce((sum, rank) => sum + points(rank), 0) % 10;

/** A rank as printed on the card's corner: A, 2 to 10, J, Q, K. */
export const RANK_LABELS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const rankLabel = (rank: number) => RANK_LABELS[rank] ?? "";

/** The four suits: spade, heart, diamond, club. Hearts and diamonds are red. */
export type Suit = 0 | 1 | 2 | 3;
export const isRed = (suit: Suit) => suit === 1 || suit === 2;

/**
 * A hand's suits, in deal order P1 B1 P2 B2 P3 B3. The contract draws ranks only, so suits are for
 * show: drawn at random once per outcome, the same on the felt and on the receipt.
 */
const suitCache = new WeakMap<BaccaratHand, Suit[]>();
export function suitsOf(hand: BaccaratHand): Suit[] {
  let suits = suitCache.get(hand);
  if (!suits) {
    suits = Array.from({ length: 6 }, () => Math.floor(Math.random() * 4) as Suit);
    suitCache.set(hand, suits);
  }
  return suits;
}

/** The suit of card `k` (0, 1 or 2) of a hand's side. */
export const suitOf = (suits: readonly Suit[], side: HandSide, k: number): Suit =>
  suits[k * 2 + (side === "banker" ? 1 : 0)] ?? 0;

/** A hand's cards on one side, as ranks. */
export const ranksOf = (hand: BaccaratHand, side: HandSide) =>
  side === "player" ? hand.playerRanks : hand.bankerRanks;

/** Whether the first two cards made a natural: 8 or 9 on either side. */
export function naturalOf(hand: BaccaratHand) {
  const player = handTotal(hand.playerRanks.slice(0, 2));
  const banker = handTotal(hand.bankerRanks.slice(0, 2));
  return player >= 8 || banker >= 8 ? { player, banker } : null;
}

export const baccaratOdds: LobbyOdds = {
  top: factorRatio(Math.max(...Object.values(FACTORS))),
  chances: () => SPOTS.map(winChance)
};
