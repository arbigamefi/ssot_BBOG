"use client";

import * as React from "react";

import { reducedMotion } from "../../../lib/reduced-motion";
import { celebrate, type Celebration } from "../room/celebrate";
import type { RoundPhase } from "../room/round-phase";
import { awaitsNumber } from "./table-model";

/** What every table takes from its room. */
export type TableProps<Outcome> = {
  houseEdgeBps: number | undefined;
  houseEdgeRate: string;
  /** The bet cannot change: one is out, or betting is closed. */
  locked: boolean;
  phase: RoundPhase;
  /** The bet's outcome, once the random number has been read. */
  outcome: Outcome | null;
  /** The room waits for the table to show `outcome` before it prints the receipt. */
  revealing: boolean;
  /** The lights are down on all but the result: nothing is paid yet. */
  hushed?: boolean;
  decimals: number;
  symbol: string;
  /** The table has started towards the result; the receipt waits for it. */
  onRolling: () => void;
  /** Every round is shown. */
  onLanded: () => void;
};

/** A game's motion, with no DOM: ball-motion.ts, wheel-motion.ts and the rest. */
export type TableMotion = {
  /** The waiting motion runs: the ball rolls, the reels spin, the dome is shaken. */
  readonly waiting: boolean;
  /** Needs frames. A motion without frames leaves it and `tick` out. */
  readonly active?: boolean;
  /** One frame. Returns how fast it moves, for the sound of it. */
  tick?: (now: number) => number | void;
  wait: () => void;
  reset: () => void;
  /** Lay out what is left at once: the tab went out of sight. */
  flush?: () => void;
  dispose: () => void;
};

/** A game, as the table needs it. Read afresh on every render, but for `create`. */
export type TableGame<Outcome, Motion extends TableMotion> = {
  rounds: (outcome: Outcome) => number;
  /** Makes the motion, once. Its events read the bet through `current`. */
  create: (table: {
    reduced: boolean;
    /** The bet being shown. */
    current: () => Outcome | null;
    /** Round `index` is shown: the next one, if any, is under way. */
    landed: (index: number) => void;
    /** Every round is shown. */
    done: () => void;
  }) => Motion;
  /** Draw the motion. Runs on every frame, outside React. */
  draw?: (motion: Motion) => void;
  /** The motion's running sound, at `speed`; 0 once it stops. */
  hum?: (motion: Motion, speed: number) => void;
  /** Overrides the motion's own `active`. */
  active?: (motion: Motion) => boolean;
  /** Forget the last result: marks, landed rounds. */
  clear: () => void;
  /** A bet is placed, after `clear`. */
  wait?: () => void;
  /** An outcome is about to be shown, after `clear`. */
  show?: (outcome: Outcome) => void;
  /** Play the motion to the outcome. */
  play: (motion: Motion, outcome: Outcome) => void;
  /** Lay the outcome out at once: it was shown before this table mounted. */
  place: (motion: Motion, outcome: Outcome) => void;
  /** Every round is shown; `win` is the net win the table pays, if any. */
  settle?: (outcome: Outcome, win: Celebration | null) => void;
  /** The lowest part of the felt that must be on screen while the number is awaited. */
  inView?: React.RefObject<HTMLElement | null>;
};

/**
 * On a phone the table goes to the top of the screen, so it sits above the docked slip; elsewhere
 * it comes into view.
 */
function bringIntoView(felt: HTMLElement, lowest: HTMLElement) {
  const slip = document.querySelector("[data-slip]");
  const docked = slip ? getComputedStyle(slip).position === "fixed" : false;
  const top = felt.getBoundingClientRect().top;
  const off = docked
    ? Math.abs(top) > 2
    : top < 0 || lowest.getBoundingClientRect().bottom > window.innerHeight;
  if (off) felt.scrollIntoView?.({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
}

/**
 * What every table does with a bet. It follows the bet's chain state, never a script: the motion
 * waits while the random number is awaited, then plays to it, round after round; a refund puts it
 * back to rest; a net win is paid once every round is shown. The receipt is the proof, and the
 * table never holds it up: each motion has a deadline of its own, frames or not.
 */
export function useTable<
  Outcome extends { netResult: bigint; playerOwed: bigint },
  Motion extends TableMotion
>(props: TableProps<Outcome>, game: TableGame<Outcome, Motion>) {
  const { phase, outcome, hushed = false } = props;
  const feltRef = React.useRef<HTMLElement>(null);
  const motionRef = React.useRef<Motion | null>(null);
  const playedRef = React.useRef<Outcome | null>(null);
  const frameRef = React.useRef(0);
  const payments = React.useRef(0);
  const latest = React.useRef({ props, game });
  latest.current = { props, game };

  const [round, setRound] = React.useState<{ k: number; n: number } | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [paid, setPaid] = React.useState<{ id: number; win: Celebration } | null>(null);

  const draw = React.useCallback(() => {
    if (motionRef.current) latest.current.game.draw?.(motionRef.current);
  }, []);

  /** Draw frames until the motion stops. */
  const loop = React.useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    const step = (now: number) => {
      const motion = motionRef.current;
      if (!motion?.tick) return;
      const { hum, active } = latest.current.game;
      const speed = motion.tick(now);
      hum?.(motion, speed ?? 0);
      draw();
      if (active ? active(motion) : motion.active) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  }, [draw]);

  /** Take the paid chips off the felt. */
  const unpay = React.useCallback(() => setPaid(null), []);

  /** Forget the last result. */
  const clear = React.useCallback(() => {
    setRound(null);
    setPlaying(false);
    setDone(false);
    setPaid(null);
    latest.current.game.clear();
  }, []);

  /** Put the motion back to rest. */
  const rest = React.useCallback(() => {
    const motion = motionRef.current;
    if (!motion) return;
    motion.reset();
    latest.current.game.hum?.(motion, 0);
    draw();
    loop();
  }, [draw, loop]);

  const settle = React.useCallback((current: Outcome) => {
    const win = celebrate(current);
    setRound(null);
    setPlaying(false);
    setDone(true);
    setPaid(win && { id: payments.current++, win });
    latest.current.game.settle?.(current, win);
  }, []);

  React.useEffect(() => {
    const motion = latest.current.game.create({
      reduced: reducedMotion(),
      current: () => playedRef.current,
      landed: (index) => {
        const n = playedRef.current ? latest.current.game.rounds(playedRef.current) : 0;
        if (n > 1 && index + 1 < n) setRound({ k: index + 2, n });
      },
      done: () => {
        if (motionRef.current) latest.current.game.hum?.(motionRef.current, 0);
        if (playedRef.current) settle(playedRef.current);
        // Drawn here too: a deadline lays the result out with no frame to follow.
        draw();
        latest.current.props.onLanded();
      }
    });
    motionRef.current = motion;
    draw();
    loop();
    const onVisibility = () => {
      if (document.hidden) motion.flush?.();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(frameRef.current);
      motion.dispose();
      motionRef.current = null;
    };
  }, [draw, loop, settle]);

  // The random number is awaited. The waiting motion ends for a refund, but runs on when the number
  // arrives, so the result starts from the speed it has.
  const waiting = awaitsNumber(phase) && !outcome;
  const hasOutcome = Boolean(outcome);
  React.useEffect(() => {
    const motion = motionRef.current;
    if (!motion) return;
    if (!waiting) {
      if (motion.waiting && !hasOutcome) rest();
      return;
    }
    const { game } = latest.current;
    playedRef.current = null;
    clear();
    game.wait?.();
    motion.wait();
    game.hum?.(motion, 0);
    draw();
    loop();
    if (feltRef.current && game.inView?.current)
      bringIntoView(feltRef.current, game.inView.current);
  }, [clear, draw, hasOutcome, loop, rest, waiting]);

  // The number is in. The room's and the game's props are read once per outcome.
  React.useEffect(() => {
    const motion = motionRef.current;
    if (!motion) return;
    if (!outcome) {
      if (!playedRef.current) return;
      playedRef.current = null;
      clear();
      rest();
      return;
    }
    if (playedRef.current === outcome) return;
    const { game, props } = latest.current;
    const n = game.rounds(outcome);
    playedRef.current = outcome;
    clear();
    if (n === 0) return;
    game.show?.(outcome);
    if (props.revealing || motion.waiting) {
      props.onRolling();
      setPlaying(true);
      if (n > 1) setRound({ k: 1, n });
      game.play(motion, outcome);
      loop();
    } else {
      game.place(motion, outcome);
      settle(outcome);
      draw();
    }
  }, [clear, draw, loop, outcome, rest, settle]);

  return {
    feltRef,
    motionRef,
    draw,
    loop,
    rest,
    clear,
    unpay,
    waiting,
    /** The round under way, when the bet has more than one. */
    round,
    /** The motion plays to the result. */
    playing,
    /** Every round is shown. */
    done,
    hushed,
    /** What the table pays. Won and lost look the same until the lights come back up. */
    paid: hushed ? null : paid,
    decimals: props.decimals,
    symbol: props.symbol
  };
}

export type Table = Pick<
  ReturnType<typeof useTable>,
  "feltRef" | "hushed" | "paid" | "decimals" | "symbol"
>;

/** The last results the table shows, newest first: this visit only. */
export function useHistory<Item extends object>(limit: number) {
  const [history, setHistory] = React.useState<Array<Item & { id: number }>>([]);
  const nextId = React.useRef(0);
  const record = React.useCallback(
    (items: readonly Item[]) => {
      const added = items.map((item) => ({ ...item, id: nextId.current++ })).reverse();
      setHistory((list) => [...added, ...list].slice(0, limit));
    },
    [limit]
  );
  return [history, record] as const;
}
