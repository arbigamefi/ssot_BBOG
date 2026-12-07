import { multiplier, sharePayout, type LobbyOdds } from "../payout";

// Roulette as RouletteModule plays it. A bet is one set of numbers: every chip adds its spot's
// numbers to it, and any number in the set pays 37 over how many there are.

/** The pockets in the wheel's order, clockwise. */
export const WHEEL_ORDER: readonly number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
  31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
];

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type PocketColour = "red" | "black" | "zero";

export const pocketColour = (n: number): PocketColour =>
  n === 0 ? "zero" : RED.has(n) ? "red" : "black";

/** How a spot is named in copy: `casino.roulette.spot.<name>`, with `n`, `from`, `to` or `c`. */
export type SpotName =
  | { key: "number"; n: number }
  | { key: "low" | "high" | "even" | "odd" | "red" | "black" }
  | { key: "dozen"; from: number; to: number }
  | { key: "column"; c: number };

export type RouletteSpot = {
  key: string;
  numbers: readonly number[];
  name: SpotName;
  /** Where the spot is printed: grid row and column on the horizontal layout. */
  row: string;
  column: string;
  kind: "number" | "side" | "column";
};

const NUMBERS = Array.from({ length: 36 }, (_, i) => i + 1);

const EVEN_MONEY: ReadonlyArray<[key: string, name: SpotName, covers: (n: number) => boolean]> = [
  ["1-18", { key: "low" }, (n) => n <= 18],
  ["EVEN", { key: "even" }, (n) => n % 2 === 0],
  ["RED", { key: "red" }, (n) => RED.has(n)],
  ["BLACK", { key: "black" }, (n) => !RED.has(n)],
  ["ODD", { key: "odd" }, (n) => n % 2 === 1],
  ["19-36", { key: "high" }, (n) => n > 18]
];
const DOZENS = ["1st 12", "2nd 12", "3rd 12"] as const;

/**
 * The layout, printed the way players know it on every screen: 0 on the left, three rows of
 * twelve with 3, 6, … 36 on top, the column bets at the right end, the dozens and then the
 * even-money bets along the front.
 */
export const ROULETTE_SPOTS: readonly RouletteSpot[] = [
  {
    key: "0",
    numbers: [0],
    name: { key: "number", n: 0 },
    row: "1 / span 3",
    column: "1",
    kind: "number"
  },
  ...NUMBERS.map(
    (n): RouletteSpot => ({
      key: String(n),
      numbers: [n],
      name: { key: "number", n },
      row: String(3 - ((n - 1) % 3)),
      column: String(Math.ceil(n / 3) + 1),
      kind: "number"
    })
  ),
  ...DOZENS.map(
    (key, d): RouletteSpot => ({
      key,
      numbers: NUMBERS.filter((n) => Math.ceil(n / 12) === d + 1),
      name: { key: "dozen", from: d * 12 + 1, to: d * 12 + 12 },
      row: "4",
      column: `${2 + d * 4} / span 4`,
      kind: "side"
    })
  ),
  ...EVEN_MONEY.map(
    ([key, name, covers], i): RouletteSpot => ({
      key,
      numbers: NUMBERS.filter(covers),
      name,
      row: "5",
      column: `${2 + i * 2} / span 2`,
      kind: "side"
    })
  ),
  ...[1, 2, 3].map(
    (c): RouletteSpot => ({
      key: `col${c}`,
      numbers: NUMBERS.filter((n) => (n - c) % 3 === 0),
      name: { key: "column", c },
      row: String(4 - c),
      column: "14",
      kind: "column"
    })
  )
];

const SPOT_BY_KEY = new Map(ROULETTE_SPOTS.map((spot) => [spot.key, spot]));

export const rouletteSpot = (key: string) => SPOT_BY_KEY.get(key);

/** Every number the chips cover, once each, lowest first. */
export function coveredNumbers(spots: readonly string[]): number[] {
  const covered = new Set(spots.flatMap((key) => SPOT_BY_KEY.get(key)?.numbers ?? []));
  return [...covered].sort((a, b) => a - b);
}

/** Whether these chips are the bet that covered exactly these numbers. */
export function spotsMatch(spots: readonly string[], numbers: readonly number[]) {
  const covered = coveredNumbers(spots);
  return covered.length === numbers.length && covered.every((n, i) => n === numbers[i]);
}

/** The outside bet that covers exactly these numbers, lowest first, if there is one. */
export function outsideBet(numbers: readonly number[]): SpotName | undefined {
  return ROULETTE_SPOTS.find((spot) => spot.kind !== "number" && spotsMatch([spot.key], numbers))
    ?.name;
}

/** Outside bets first, in the layout's order, then numbers, lowest first. */
function spotOrder(spot: RouletteSpot) {
  return spot.kind === "number" ? 100 + spot.numbers[0]! : ROULETTE_SPOTS.indexOf(spot);
}

/**
 * The bet's name parts: one spot is its name; several are the spots themselves, outside bets
 * first; past four, the first three and how many more.
 */
export function betNames(spots: readonly string[]): { names: SpotName[]; more: number } {
  const sorted = spots
    .map((key) => SPOT_BY_KEY.get(key))
    .filter((spot): spot is RouletteSpot => Boolean(spot))
    .sort((a, b) => spotOrder(a) - spotOrder(b))
    .map((spot) => spot.name);
  return sorted.length > 4
    ? { names: sorted.slice(0, 3), more: sorted.length - 3 }
    : { names: sorted, more: 0 };
}

/** Runs of numbers, as the slip prints which numbers a bet covers: "1–3, 7–9, 12". */
export function numberRuns(numbers: readonly number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    out.push(
      j - i >= 2
        ? `${sorted[i]}–${sorted[j]}`
        : j > i
          ? `${sorted[i]}, ${sorted[j]}`
          : String(sorted[i])
    );
    i = j;
  }
  return out.join(", ");
}

/** Why a set of chips cannot be bet: it covers no number, or all 37. */
export function rouletteSelection(covered: number): "empty" | "all" | undefined {
  return covered === 0 ? "empty" : covered >= 37 ? "all" : undefined;
}

export const roulettePayout = (perRound: bigint, covered: number, houseEdgeBps: number) =>
  sharePayout(perRound, 37, covered, houseEdgeBps);

export const rouletteMultiplier = (covered: number, houseEdgeBps: number) =>
  multiplier((stake) => roulettePayout(stake, covered, houseEdgeBps));

/** The win chance in percent, to one decimal: "48.6". */
export const rouletteChance = (covered: number) => ((covered / 37) * 100).toFixed(1);

/** The spot whose chip a win is paid on: the first placed spot that covers the number. */
export function winningSpot(spots: readonly string[], value: number): string | undefined {
  return spots.find((key) => SPOT_BY_KEY.get(key)?.numbers.includes(value));
}

export const rouletteOdds: LobbyOdds = {
  top: { numerator: 37n, denominator: 1n },
  // One number up to 36.
  chances: () => [100 / 37, 3600 / 37]
};
