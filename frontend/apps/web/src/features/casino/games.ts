/** The games this site has a table for, in the order they stand on the floor, simplest first. */
export const GAME_SLUGS = [
  "coin-toss",
  "dice",
  "roulette",
  "baccarat",
  "sic-bo",
  "slots",
  "plinko",
  "keno"
] as const;

export type GameSlug = (typeof GAME_SLUGS)[number];

export function isGameSlug(slug: string): slug is GameSlug {
  return (GAME_SLUGS as readonly string[]).includes(slug);
}

type CamelCase<Slug extends string> = Slug extends `${infer Head}-${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}`
  : Slug;

/** A game's key in the translations: `coinToss` for `coin-toss`. */
export function gameKey<Slug extends string>(slug: Slug) {
  return slug.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()) as CamelCase<Slug>;
}
