import type { SignedAmount } from "../receipt/receipt";
import { baccaratOdds } from "./baccarat/baccarat-rules";
import { coinOdds } from "./coin-toss/coin-rules";
import { diceOdds } from "./dice/dice-rules";
import type { GameSlug } from "./games";
import { kenoOdds } from "./keno/keno-rules";
import { multiplier, payoutAt, type LobbyOdds } from "./payout";
import { plinkoOdds } from "./plinko/plinko-rules";
import { rouletteOdds } from "./roulette/roulette-rules";
import { sicBoOdds } from "./sic-bo/sicbo-rules";
import { slotsOdds } from "./slots/slots-rules";

const ODDS: Record<GameSlug, LobbyOdds> = {
  "coin-toss": coinOdds,
  dice: diceOdds,
  roulette: rouletteOdds,
  baccarat: baccaratOdds,
  "sic-bo": sicBoOdds,
  slots: slotsOdds,
  plinko: plinkoOdds,
  keno: kenoOdds
};

/**
 * The most one unit pays at a game, after the house edge. Coin toss always pays that; the others pay
 * up to it.
 */
export function topMultiplier(
  slug: GameSlug,
  houseEdgeBps: number
): { value: SignedAmount; fixed: boolean } {
  const pays = multiplier((stake) => payoutAt(stake, ODDS[slug].top, houseEdgeBps));
  return {
    value: { ...pays, fraction: pays.fraction.replace(/0+$/, "") },
    fixed: slug === "coin-toss"
  };
}

/** The lowest and highest win chance, in percent, of the bets a game's room offers. */
export function winChanceRange(slug: GameSlug, houseEdgeBps: number): readonly [number, number] {
  const chances = ODDS[slug].chances(houseEdgeBps);
  return [Math.min(...chances), Math.max(...chances)];
}

/** A win chance as the lobby prints it: one decimal, two under 1%. */
export function formatWinChance(percent: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: percent < 1 ? 2 : 1
  }).format(percent / 100);
}
