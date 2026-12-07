import type { SicBoKind } from "@ssot/ssot/encoding";

import { factorPayout, FACTOR_ONE, factorRatio, multiplier, type LobbyOdds } from "../payout";
import type { OutcomeOf } from "../room/outcome";

// Sic bo as SicBoModule plays it: three dice and one bet on one area of the layout. Small (4 to 10)
// and Big (11 to 17) lose on any triple; a total pays 216 over its ways; a single face pays for
// every die that shows it.

export type SicBoOutcome = OutcomeOf<"sic-bo">;
export type Dice = readonly [number, number, number];

/** An area of the layout: what you bet on. */
export type Area = { kind: SicBoKind; value: number };

/** What each area pays, in ten-thousandths of the stake: the module's own table. */
const FACTORS = {
  smallBig: 20_571,
  anyTriple: 360_000,
  specificTriple: 2_160_000,
  specificDouble: 135_000,
  /** For one die that shows the face. */
  singleFace: 20_000
};

/** Every roll of three dice. */
const ROLLS = 6 ** 3;
/** In how many of them each total comes up, from 4 to 17. */
const TOTAL_WAYS = [3, 6, 10, 15, 21, 25, 27, 27, 25, 21, 15, 10, 6, 3];
const totalWays = (total: number) => TOTAL_WAYS[total - 4] ?? 0;

const FACES = [1, 2, 3, 4, 5, 6] as const;
const TOTALS = Array.from({ length: 14 }, (_, k) => k + 4);

/**
 * The layout as it is printed on the felt, row by row: Small, Any triple and Big; the doubles and
 * the triples; the totals 4 to 17; the single faces.
 */
export const ROWS: ReadonlyArray<{ id: "a" | "b" | "c" | "d"; areas: readonly Area[] }> = [
  {
    id: "a",
    areas: [
      { kind: "small", value: 0 },
      { kind: "anyTriple", value: 0 },
      { kind: "big", value: 0 }
    ]
  },
  {
    id: "b",
    areas: [
      ...FACES.map((value) => ({ kind: "specificDouble" as const, value })),
      ...FACES.map((value) => ({ kind: "specificTriple" as const, value }))
    ]
  },
  { id: "c", areas: TOTALS.map((value) => ({ kind: "total" as const, value })) },
  { id: "d", areas: FACES.map((value) => ({ kind: "singleFace" as const, value })) }
];

export const sameArea = (a: Area, b: Area) => a.kind === b.kind && a.value === b.value;
export const areaKey = (area: Area) => `${area.kind}:${area.value}`;

/** A total pays 216 over the ways three dice make it. */
const totalFactor = (total: number) => {
  const ways = totalWays(total);
  return ways > 0 ? Math.floor((ROLLS * FACTOR_ONE) / ways) : 0;
};

/** What a roll pays an area: SicBoModule's factor. */
export function factorOf({ kind, value }: Area, dice: Dice) {
  const [a, b, c] = dice;
  const total = a + b + c;
  const triple = a === b && b === c;
  const count = dice.filter((die) => die === value).length;
  switch (kind) {
    case "small":
      return !triple && total <= 10 ? FACTORS.smallBig : 0;
    case "big":
      return !triple && total >= 11 ? FACTORS.smallBig : 0;
    case "anyTriple":
      return triple ? FACTORS.anyTriple : 0;
    case "specificTriple":
      return triple && a === value ? FACTORS.specificTriple : 0;
    case "total":
      return total === value ? totalFactor(value) : 0;
    case "specificDouble":
      return count >= 2 ? FACTORS.specificDouble : 0;
    case "singleFace":
      return FACTORS.singleFace * count;
  }
}

/** An area's printed factor: a single face is quoted for one die that shows it. */
export function headlineFactor({ kind, value }: Area) {
  switch (kind) {
    case "small":
    case "big":
      return FACTORS.smallBig;
    case "anyTriple":
      return FACTORS.anyTriple;
    case "specificTriple":
      return FACTORS.specificTriple;
    case "specificDouble":
      return FACTORS.specificDouble;
    case "total":
      return totalFactor(value);
    case "singleFace":
      return FACTORS.singleFace;
  }
}

/** The most an area can pay: a single face on all three dice. */
export const topFactor = (area: Area) =>
  headlineFactor(area) * (area.kind === "singleFace" ? 3 : 1);

/** What a win on an area pays per unit staked: 2.01, 35.28, 1.96 a die. */
export function areaMultiplier(area: Area, houseEdgeBps: number, dice = 1) {
  const factor = headlineFactor(area) * (area.kind === "singleFace" ? dice : 1);
  return multiplier((stake) => factorPayout(stake, factor, houseEdgeBps));
}

/** In how many of the 216 rolls an area wins. */
function winningRolls({ kind, value }: Area) {
  switch (kind) {
    case "small":
    case "big":
      return 105;
    case "anyTriple":
      return 6;
    case "specificTriple":
      return 1;
    case "specificDouble":
      return 16;
    case "total":
      return totalWays(value);
    case "singleFace":
      return 91;
  }
}

const winChance = (area: Area) => (winningRolls(area) / ROLLS) * 100;

/** A win chance in percent, as printed: one decimal, two under 1% (a chosen triple is 0.46%). */
export function areaChance(area: Area) {
  const chance = winChance(area);
  return chance.toFixed(chance < 1 ? 2 : 1);
}

export const diceTotal = (dice: Dice) => dice[0] + dice[1] + dice[2];

const AREAS = ROWS.flatMap((row) => row.areas);

export const sicBoOdds: LobbyOdds = {
  top: factorRatio(Math.max(...AREAS.map(topFactor))),
  chances: () => AREAS.map(winChance)
};
