import { lessHouseEdge, multiplier, type LobbyOdds } from "../payout";

// Slots as SlotsModule plays it: three reels of eight symbols, all equally likely. Three sevens pay
// 64 times the stake, any other three alike 16, exactly two alike 2 (docs/games/slots.md).

/** 0 cherry, 1 lemon, 2 bell, 3 diamond, 4 crown, 5 star, 6 bar, 7 seven. */
export const SYMBOLS = [
  "cherry",
  "lemon",
  "bell",
  "diamond",
  "crown",
  "star",
  "bar",
  "seven"
] as const;
export const SEVEN = 7;

export type SlotsLine = "jackpot" | "three" | "pair";
export type Multiple = 0 | 2 | 16 | 64;

/** The pay table, top line first: what each line pays, and in how many of 512 spins. */
export const PAY_LINES: ReadonlyArray<{
  key: SlotsLine;
  multiple: Exclude<Multiple, 0>;
  count: number;
}> = [
  { key: "jackpot", multiple: 64, count: 1 },
  { key: "three", multiple: 16, count: 7 },
  { key: "pair", multiple: 2, count: 168 }
];
export const OUTCOMES = 512;
/** Spins that pay anything: 1 + 7 + 168. */
export const WINNING = PAY_LINES.reduce((sum, line) => sum + line.count, 0);

/** What a spin pays per unit staked, before the house edge. */
export function slotsMultiple([a, b, c]: readonly number[]): Multiple {
  if (a === b && b === c) return a === SEVEN ? 64 : 16;
  if (a === b || a === c || b === c) return 2;
  return 0;
}

export function lineOf(multiple: number): SlotsLine | null {
  return multiple === 64 ? "jackpot" : multiple === 16 ? "three" : multiple === 2 ? "pair" : null;
}

/** The reels that make a spin's win: all three for three alike, the pair's two for two alike. */
export function winningReels([a, b, c]: readonly number[]): number[] {
  if (a === b && b === c) return [0, 1, 2];
  if (a === b) return [0, 1];
  if (a === c) return [0, 2];
  if (b === c) return [1, 2];
  return [];
}

export function slotsPayout(perRound: bigint, multiple: number, houseEdgeBps: number) {
  return lessHouseEdge(perRound * BigInt(multiple), houseEdgeBps);
}

export function lineMultiplier(multiple: number, houseEdgeBps: number) {
  return multiplier((stake) => slotsPayout(stake, multiple, houseEdgeBps));
}

const CHANCE = (WINNING / OUTCOMES) * 100;

/** The win chance in percent, to one decimal: "34.4". */
export const slotsChance = () => CHANCE.toFixed(1);

export const slotsOdds: LobbyOdds = {
  top: { numerator: BigInt(PAY_LINES[0]!.multiple), denominator: 1n },
  chances: () => [CHANCE]
};
