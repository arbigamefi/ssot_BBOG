import { KENO_FACTORS, kenoFactor } from "@ssot/ssot/payout-factors";

import { factorPayout, factorRatio, multiplier, winsNet, type LobbyOdds } from "../payout";

// Keno as KenoModule plays it: fifteen numbers, five drawn, one to five picked. What each number of
// hits pays comes from the contract's table (@ssot/ssot/payout-factors). Some of it is less than the
// stake, and with four or five picks even no hits pays more than it (docs/games/keno.md).

export const POOL = 15;
export const DRAWN = 5;
export const MAX_PICKS = 5;

const choose = (n: number, k: number) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};
/** Every draw of five from fifteen: 3003. */
export const OUTCOMES = choose(POOL, DRAWN);
/** In how many of the 3003 draws `hits` of `picked` numbers come up. */
export const ways = (picked: number, hits: number) =>
  choose(picked, hits) * choose(POOL - picked, DRAWN - hits);

export function kenoPayout(perRound: bigint, picked: number, hits: number, houseEdgeBps: number) {
  return factorPayout(perRound, kenoFactor(picked, hits), houseEdgeBps);
}

export function hitMultiplier(picked: number, hits: number, houseEdgeBps: number) {
  return multiplier((stake) => kenoPayout(stake, picked, hits, houseEdgeBps));
}

/** Whether `hits` pays back more than the stake. */
export function paysMore(picked: number, hits: number, houseEdgeBps: number) {
  return winsNet((stake) => kenoPayout(stake, picked, hits, houseEdgeBps));
}

/** The chance of a net win, in percent. */
function netWinChance(picked: number, houseEdgeBps: number) {
  let winning = 0;
  for (let hits = 0; hits <= picked; hits++)
    if (paysMore(picked, hits, houseEdgeBps)) winning += ways(picked, hits);
  return (winning / OUTCOMES) * 100;
}

/** The same to one decimal: "24.2" for three picks at a 2% edge. */
export function kenoChance(picked: number, houseEdgeBps: number) {
  if (picked < 1 || picked > MAX_PICKS) return "0.0";
  return netWinChance(picked, houseEdgeBps).toFixed(1);
}

/** How often `hits` comes up: a percent to one decimal from 1%, otherwise one in so many. */
export function hitOdds(picked: number, hits: number) {
  const w = ways(picked, hits);
  const percent = (w / OUTCOMES) * 100;
  return percent >= 1
    ? ({ kind: "percent", value: percent.toFixed(1) } as const)
    : ({ kind: "oneIn", value: Math.round(OUTCOMES / w) } as const);
}

/** The number of hits that pays the most of these rounds: the one the chips are paid onto. */
export function bestHits(picked: number, hits: readonly number[]) {
  return hits.reduce(
    (best, h) => (kenoFactor(picked, h) > kenoFactor(picked, best) ? h : best),
    hits[0] ?? 0
  );
}

/**
 * A quick pick: as many numbers as `picks` holds, or five when it is empty, and never the same ones
 * again. It only fills in the player's own choice; the draw's numbers come from the chain.
 */
export function quickPick(picks: readonly number[]): number[] {
  const numbers = Array.from({ length: POOL }, (_, i) => i + 1);
  for (let i = POOL - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j]!, numbers[i]!];
  }
  const picked = numbers.slice(0, picks.length || MAX_PICKS).sort((a, b) => a - b);
  return picked.every((n) => picks.includes(n)) ? quickPick(picks) : picked;
}

/** The most `picked` numbers can pay, as the module's factor. */
export function topGain(picked: number) {
  const row = KENO_FACTORS[picked];
  return row ? Math.max(...row) : undefined;
}

const PICKS = Array.from({ length: MAX_PICKS }, (_, i) => i + 1);

export const kenoOdds: LobbyOdds = {
  top: factorRatio(Math.max(...PICKS.map((picked) => topGain(picked) ?? 0))),
  chances: (houseEdgeBps) => PICKS.map((picked) => netWinChance(picked, houseEdgeBps))
};
