import type { PlinkoRisk } from "@ssot/ssot/encoding";

import { factorPayout, factorRatio, multiplier, winsNet, type LobbyOdds } from "../payout";

// Plinko as PlinkoModule plays it: eight rows, each a fair left or right, and the cup is the number
// of rights. The three risks share the cups and their odds and only pay them differently
// (docs/games/plinko.md).

export const ROWS = 8;
export const CUPS = ROWS + 1;
export const CUP_LIST = Array.from({ length: CUPS }, (_, k) => k);

export type { PlinkoRisk };
export const RISKS: readonly PlinkoRisk[] = ["low", "medium", "high"];

/** What each cup pays, in ten-thousandths of the stake: the module's own table. */
export const FACTORS: Record<PlinkoRisk, readonly number[]> = {
  low: [15264, 13083, 10902, 9812, 8722, 9812, 10902, 13083, 15264],
  medium: [82714, 34464, 16542, 6892, 2067, 6892, 16542, 34464, 82714],
  high: [246153, 61538, 13186, 3076, 0, 3076, 13186, 61538, 246153]
};

/** In how many of the 256 paths a ball lands in each cup. */
export const WEIGHTS = [1, 8, 28, 56, 70, 56, 28, 8, 1] as const;
const PATHS = 2 ** ROWS;

export function plinkoPayout(
  perRound: bigint,
  risk: PlinkoRisk,
  cup: number,
  houseEdgeBps: number
) {
  return factorPayout(perRound, FACTORS[risk][cup] ?? 0, houseEdgeBps);
}

export function cupMultiplier(risk: PlinkoRisk, cup: number, houseEdgeBps: number) {
  return multiplier((stake) => plinkoPayout(stake, risk, cup, houseEdgeBps));
}

/**
 * The same pay as the narrow cups print it: three figures, still cut down (24.12 → 24.1, 8.10
 * stays 8.10).
 */
export function cupFigure(risk: PlinkoRisk, cup: number, houseEdgeBps: number) {
  const pay = cupMultiplier(risk, cup, houseEdgeBps);
  const keep = Math.max(0, 3 - pay.whole.length);
  return { ...pay, fraction: pay.fraction.slice(0, keep) };
}

/** Whether `cup` pays back more than the stake. */
export function paysMore(risk: PlinkoRisk, cup: number, houseEdgeBps: number) {
  return winsNet((stake) => plinkoPayout(stake, risk, cup, houseEdgeBps));
}

/** How often a ball lands in `cup`, in percent to one decimal: "27.3" for the middle. */
export const cupOdds = (cup: number) => (((WEIGHTS[cup] ?? 0) / PATHS) * 100).toFixed(1);

/** The chance of a net win per ball, in percent. */
function netWinChance(risk: PlinkoRisk, houseEdgeBps: number) {
  let winning = 0;
  for (const cup of CUP_LIST) if (paysMore(risk, cup, houseEdgeBps)) winning += WEIGHTS[cup]!;
  return (winning / PATHS) * 100;
}

/** The same to one decimal. At a 2% edge it is 28.9 for every risk: the outer six cups win. */
export const plinkoChance = (risk: PlinkoRisk, houseEdgeBps: number) =>
  netWinChance(risk, houseEdgeBps).toFixed(1);

/** A ball's path as the outcome reports it, as rights: true for a right. */
export const pathBits = (path: ReadonlyArray<"L" | "R">) => path.map((step) => step === "R");

/** The cup that pays the most of these balls: the one the chips are paid onto. */
export function bestCup(risk: PlinkoRisk, cups: readonly number[]) {
  const factor = (cup: number) => FACTORS[risk][cup] ?? 0;
  return cups.reduce((best, cup) => (factor(cup) > factor(best) ? cup : best), cups[0] ?? 0);
}

export const plinkoOdds: LobbyOdds = {
  top: factorRatio(Math.max(...FACTORS.high)),
  chances: (houseEdgeBps) => RISKS.map((risk) => netWinChance(risk, houseEdgeBps))
};
