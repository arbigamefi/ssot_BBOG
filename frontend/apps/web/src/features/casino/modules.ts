/** The games this site has a table for, in the order they stand on the floor, simplest first. */
export const CASINO_MODULE_SLUGS = [
  "coin-toss",
  "dice",
  "roulette",
  "baccarat",
  "sic-bo",
  "slots",
  "plinko",
  "keno"
] as const;

export type CasinoModuleSlug = (typeof CASINO_MODULE_SLUGS)[number];

export function isCasinoModuleSlug(slug: string): slug is CasinoModuleSlug {
  return (CASINO_MODULE_SLUGS as readonly string[]).includes(slug);
}
