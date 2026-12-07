// What the Solidity modules pay, in ten-thousandths of the stake and before the house edge, which
// GameHub takes from the payout (ADR-0007). Change these only with the modules:
// apps/web/src/features/casino/module-oracle.anvil.test.ts plays both and compares.
//
// No imports here, so that a page showing payouts loads no ABI decoder.

export const FACTOR_ONE = 10_000;

/** By the numbers played, then the numbers hit. */
export const KENO_FACTORS: Record<number, readonly number[]> = {
  1: [7500, 15000],
  2: [7777, 7000, 35000],
  3: [9479, 5055, 11375, 113750],
  4: [13000, 4550, 6066, 27300, 546000],
  5: [19861, 4766, 4170, 11122, 100100, 5005000]
};

export function kenoFactor(played: number, hits: number): number {
  return KENO_FACTORS[played]?.[hits] ?? 0;
}

/** By the cup the ball lands in. */
export const PLINKO_FACTORS = {
  low: [15264, 13083, 10902, 9812, 8722, 9812, 10902, 13083, 15264],
  medium: [82714, 34464, 16542, 6892, 2067, 6892, 16542, 34464, 82714],
  high: [246153, 61538, 13186, 3076, 0, 3076, 13186, 61538, 246153]
} as const satisfies Record<string, readonly number[]>;

/** What three reels pay, as a multiple of the stake: the symbols are 0 to 7, and 7 is the seven. */
export function slotsMultiple([a, b, c]: readonly number[]): 0 | 2 | 16 | 64 {
  if (a === b && b === c) return a === 7 ? 64 : 16;
  if (a === b || a === c || b === c) return 2;
  return 0;
}

export const BACCARAT_FACTORS = { player: 22414, banker: 21813, tie: 104793 } as const;

export const SIC_BO_FACTORS = {
  smallBig: 20_571,
  anyTriple: 360_000,
  specificTriple: 2_160_000,
  specificDouble: 135_000,
  /** For each die that shows the face. */
  singleFace: 20_000
} as const;

/** Every roll of three dice. */
export const SIC_BO_ROLLS = 6 ** 3;
const TOTAL_WAYS = [3, 6, 10, 15, 21, 25, 27, 27, 25, 21, 15, 10, 6, 3];

/** In how many of them a total comes up; triples have their own areas, so it runs from 4 to 17. */
export function sicBoTotalWays(total: number): number {
  return TOTAL_WAYS[total - 4] ?? 0;
}

type SicBoKind =
  | "small"
  | "big"
  | "anyTriple"
  | "specificTriple"
  | "total"
  | "specificDouble"
  | "singleFace";

/** What three dice pay an area of the layout. */
export function sicBoFactor(
  kind: SicBoKind,
  value: number,
  dice: readonly [number, number, number]
): number {
  const [a, b, c] = dice;
  const total = a + b + c;
  const triple = a === b && b === c;
  const count = dice.filter((die) => die === value).length;
  switch (kind) {
    case "small":
      return !triple && total <= 10 ? SIC_BO_FACTORS.smallBig : 0;
    case "big":
      return !triple && total >= 11 ? SIC_BO_FACTORS.smallBig : 0;
    case "anyTriple":
      return triple ? SIC_BO_FACTORS.anyTriple : 0;
    case "specificTriple":
      return triple && a === value ? SIC_BO_FACTORS.specificTriple : 0;
    case "total":
      return total === value ? sicBoTotalFactor(value) : 0;
    case "specificDouble":
      return count >= 2 ? SIC_BO_FACTORS.specificDouble : 0;
    case "singleFace":
      return SIC_BO_FACTORS.singleFace * count;
  }
}

/** A total pays 216 over the ways three dice make it. */
export function sicBoTotalFactor(total: number): number {
  const ways = sicBoTotalWays(total);
  return ways > 0 ? Math.floor((SIC_BO_ROLLS * FACTOR_ONE) / ways) : 0;
}
