import type { CasinoModuleSlug } from "./modules";

/** The order the games stand in on the floor, simplest first. */
const LOBBY_ORDER: readonly CasinoModuleSlug[] = [
  "coin-toss",
  "dice",
  "roulette",
  "baccarat",
  "sic-bo",
  "slots",
  "plinko",
  "keno"
];

export function inLobbyOrder<T extends { slug: CasinoModuleSlug }>(games: readonly T[]): T[] {
  return [...games].sort((a, b) => LOBBY_ORDER.indexOf(a.slug) - LOBBY_ORDER.indexOf(b.slug));
}
