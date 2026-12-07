"use client";

import * as React from "react";

import { reducedMotion } from "../table-room/table-controls";

/**
 * How long each game's table may show a result before the reveal counts as done without its
 * callback, in ms: the first round, each round between it and the last, and the last of several.
 * Each motion has its own deadline, frames or not, and the fallback leaves some room after it; the
 * motions' tests hold them to it.
 */
const REVEAL_MS: Record<string, { first: number; between: number; last: number }> = {
  dice: { first: 5_900, between: 1_700, last: 2_900 },
  roulette: { first: 6_600, between: 3_900, last: 5_900 },
  slots: { first: 6_900, between: 3_300, last: 5_400 },
  keno: { first: 5_900, between: 2_700, last: 4_600 },
  plinko: { first: 4_700, between: 600, last: 3_000 },
  "coin-toss": { first: 3_900, between: 1_000, last: 2_300 },
  baccarat: { first: 6_900, between: 3_000, last: 5_200 },
  "sic-bo": { first: 3_700, between: 1_700, last: 3_200 }
};

/** The fallback for a whole bet: 0 for a game with no table to show it on. */
export function revealFallbackMs(gameSlug: string, rounds: number) {
  const game = REVEAL_MS[gameSlug];
  if (!game) return 0;
  const later = Math.max(1, rounds) - 1;
  return game.first + Math.max(0, later - 1) * game.between + Math.min(1, later) * game.last;
}

/** Everything on the table lies still, only the result lit, before it is paid or printed. */
export const STILL_MS = 600;
/** A net win's chips go down before the receipt prints. */
export const PAYING_MS = 900;

/**
 * Where the table's reveal of a result stands (docs/design/12-motion.md §5): "revealing" while the
 * ball rolls to it, "still" for a beat once it lies there, "paying" while a net win's chips go down,
 * then "revealed" and the receipt prints.
 */
export type StageReveal = {
  betId: bigint;
  phase: "revealing" | "still" | "paying" | "revealed";
};

/**
 * The stage's reveal of a bet's result. The animation's completion callback or the per-game
 * fallback timer ends "revealing", whichever comes first; the beats after it run on timers, so no
 * result waits for animation frames. Reduced motion skips the beats.
 */
export function useStageReveal() {
  const [stageReveal, setStageReveal] = React.useState<StageReveal | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>();
  const playingRef = React.useRef<{ betId: bigint; pays: boolean } | null>(null);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  const completeStageReveal = React.useCallback(() => {
    const playing = playingRef.current;
    if (!playing) return;
    playingRef.current = null;
    clearTimer();
    const { betId, pays } = playing;
    const beats: Array<[StageReveal["phase"], number]> = reducedMotion()
      ? [["revealed", 0]]
      : pays
        ? [
            ["still", STILL_MS],
            ["paying", PAYING_MS],
            ["revealed", 0]
          ]
        : [
            ["still", STILL_MS],
            ["revealed", 0]
          ];
    const run = (k: number) => {
      const [phase, ms] = beats[k]!;
      setStageReveal({ betId, phase });
      timerRef.current = k + 1 < beats.length ? setTimeout(() => run(k + 1), ms) : undefined;
    };
    run(0);
  }, [clearTimer]);

  const startStageReveal = React.useCallback(
    (betId: bigint, gameSlug: string, rounds = 1, pays = false) => {
      clearTimer();
      const durationMs = revealFallbackMs(gameSlug, rounds);
      if (durationMs === 0) {
        playingRef.current = null;
        setStageReveal({ betId, phase: "revealed" });
        return;
      }
      playingRef.current = { betId, pays };
      setStageReveal({ betId, phase: "revealing" });
      timerRef.current = setTimeout(completeStageReveal, durationMs);
    },
    [clearTimer, completeStageReveal]
  );

  /** Ends any reveal at once: a new round, a reset or a closed result. */
  const clearStageReveal = React.useCallback(() => {
    clearTimer();
    playingRef.current = null;
    setStageReveal(null);
  }, [clearTimer]);

  React.useEffect(() => clearTimer, [clearTimer]);

  return { stageReveal, startStageReveal, completeStageReveal, clearStageReveal };
}
