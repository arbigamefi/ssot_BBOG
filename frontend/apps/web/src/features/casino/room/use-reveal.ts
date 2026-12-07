"use client";

import * as React from "react";
import type { DomainBet } from "@ssot/ssot";
import type { SSOTGameHubAPI } from "@ssot/ssot/sdk";

import { reducedMotion } from "../../../lib/reduced-motion";
import type { GameSlug } from "../games";
import { celebrate } from "./celebrate";
import { revealTimeout, type RevealMs } from "./game";
import { readCasinoOutcome, type CasinoOutcome } from "./outcome";

const READS = 5;
const READ_RETRY_MS = 1_500;
/** Everything on the table lies still, only the result lit, before it is paid or printed. */
export const STILL_MS = 600;
/** A net win's chips go down before the receipt prints. */
export const PAYING_MS = 900;

/**
 * How far the table is with showing a result (docs/design/12-motion.md §5): "revealing" while it
 * plays to it, "still" for a beat once it lies there, "paying" while a net win's chips go down, then
 * "revealed" and the receipt prints.
 */
export type RevealStage = "revealing" | "still" | "paying" | "revealed";

type Reveal = { betId: bigint; outcome: CasinoOutcome | null; stage: RevealStage };

/**
 * Reads a bet's number and times the table's reveal of it. The table says when it is done
 * (`finish`); a timer does if the table does not, so no result waits for animation frames.
 */
export function useReveal({
  bet,
  slug,
  revealMs,
  gameHub
}: {
  bet: DomainBet | undefined;
  slug: GameSlug;
  revealMs: RevealMs;
  gameHub: Pick<SSOTGameHubAPI, "getBetParams" | "getBetRandomWords"> | undefined;
}) {
  const [reveal, setReveal] = React.useState<Reveal | null>(null);
  const playing = React.useRef<(() => void) | null>(null);
  const latest = React.useRef({ bet, gameHub });
  latest.current = { bet, gameHub };

  const numberIn = bet?.state === "randomReady" || bet?.state === "finalized";
  const betId = numberIn ? bet.betId : undefined;

  // Once per bet: a second outcome would play the table again.
  React.useEffect(() => {
    if (betId === undefined) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const show = (outcome: CasinoOutcome | null, stage: RevealStage) =>
      setReveal({ betId, outcome, stage });

    const play = (outcome: CasinoOutcome) => {
      show(outcome, "revealing");
      const finish = () => {
        playing.current = null;
        clearTimeout(timer);
        if (reducedMotion()) return show(outcome, "revealed");
        show(outcome, "still");
        timer = setTimeout(() => {
          if (!celebrate(outcome)) return show(outcome, "revealed");
          show(outcome, "paying");
          timer = setTimeout(() => show(outcome, "revealed"), PAYING_MS);
        }, STILL_MS);
      };
      playing.current = finish;
      timer = setTimeout(finish, revealTimeout(revealMs, latest.current.bet?.betCount ?? 1));
    };

    const read = async (attempt: number) => {
      const { bet, gameHub } = latest.current;
      const outcome = await readCasinoOutcome({ gameHub, bet, gameSlug: slug });
      if (cancelled) return;
      if (outcome) play(outcome);
      // It cannot be read: the receipt prints without the table.
      else if (attempt === READS) show(null, "revealed");
      else timer = setTimeout(() => void read(attempt + 1), READ_RETRY_MS);
    };
    void read(1);

    return () => {
      cancelled = true;
      playing.current = null;
      clearTimeout(timer);
    };
  }, [betId, revealMs, slug]);

  /** The table has shown every round. */
  const finish = React.useCallback(() => playing.current?.(), []);

  const current = reveal && reveal.betId === betId ? reveal : null;
  return {
    outcome: current?.outcome ?? null,
    stage: current?.stage,
    /** The result is out: the table has shown it, or there is no number to show. */
    revealed: current?.stage === "revealed" || bet?.state === "refunded" || bet?.state === "voided",
    finish
  };
}
