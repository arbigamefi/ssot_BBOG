import { multiplier, sharePayout, type LobbyOdds } from "../payout";

// Dice as DiceModule plays it: a number from 1 to 100 and a line. Low wins up to the line, high
// above it, and any of the winning numbers pays 100 over how many there are.

export type DiceDirection = "under" | "over";
export type DiceBet = { direction: DiceDirection; line: number };

/** Winning numbers out of 100: low wins on 1..line, high on line+1..100. */
export function diceWins(direction: DiceDirection, line: number) {
  return direction === "under" ? line : 100 - line;
}

export function diceWinRange(direction: DiceDirection, line: number): readonly [number, number] {
  return direction === "under" ? [1, line] : [line + 1, 100];
}

/**
 * Where the line can go. The module takes 1 to 99; the room offers a win chance of 2% to 97%, as at
 * 98% a win would only pay the stake back.
 */
export function lineBounds(direction: DiceDirection): readonly [number, number] {
  return direction === "under" ? [2, 97] : [3, 98];
}

/** The same bet with its line inside the bounds. */
export function withinBounds({ direction, line }: DiceBet): DiceBet {
  const [min, max] = lineBounds(direction);
  return { direction, line: Math.min(max, Math.max(min, line)) };
}

export function dicePayout(perRound: bigint, wins: number, houseEdgeBps: number) {
  return sharePayout(perRound, 100, wins, houseEdgeBps);
}

export function diceMultiplier(wins: number, houseEdgeBps: number) {
  return multiplier((stake) => dicePayout(stake, wins, houseEdgeBps));
}

export const diceOdds: LobbyOdds = {
  top: { numerator: 100n, denominator: BigInt(lineBounds("under")[0]) },
  chances: () => lineBounds("under")
};
