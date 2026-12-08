import * as React from "react";

import { Tip } from "../../../components/tip";
import type { ReceiptGame } from "./room-receipt";

/** What a round pays at a house edge. */
export type Payout = (perRound: bigint, houseEdgeBps: number) => bigint;

/** What the slip needs to know about the game in the room. */
export type SlipGame = {
  /** Prefixes the slip's field ids: "dice", "roulette". */
  id: string;
  /** The bet in one line: "Dice, win on 1–50", "Roulette, 1–12 + 17". */
  line: string;
  /** The numbers it covers, when the line does not say: "Covers 1–12, 17". */
  covers?: string;
  /** The win chance in the notice for a stake over the limit: "50", "32.4". */
  chance: string;
  /** One winning round's payout at a house edge; the top line's when the game has `lines`. */
  payout: Payout;
  /**
   * What each winning line pays for one round, top line first: slots' pay table. The slip quotes
   * every line instead of one "If you win".
   */
  lines?: ReadonlyArray<{ label: string; payout: Payout }>;
  /** What the slip says while the bet misses a choice. */
  missing?: { lead: string; body: string };
  /** The receipt's lines about the game. */
  receipt: ReceiptGame;
};

export function SlipHeader({ right }: { right: string }) {
  return (
    <header className="flex items-baseline justify-between gap-3 text-note text-faded">
      <b className="font-semibold text-ink">ArbiGameFi</b>
      <span>{right}</span>
    </header>
  );
}

export function QuoteLine({ label, value, tip }: { label: string; value: string; tip?: string }) {
  return (
    <li className="relative flex flex-wrap items-baseline gap-x-2 py-1">
      <span>
        {label}
        {tip ? <Tip term={label}>{tip}</Tip> : null}
      </span>
      <span aria-hidden="true" className="print-leader" />
      <span className="ml-auto text-right font-semibold">{value}</span>
    </li>
  );
}

/** The bet's line, and under it the numbers it covers when the line does not say. */
export function GameLine({ game, className = "" }: { game: SlipGame; className?: string }) {
  return (
    <>
      <p className={`mt-4 text-lede font-semibold ${className}`}>{game.line}</p>
      {game.covers ? <p className="mt-1 text-note text-faded">{game.covers}</p> : null}
    </>
  );
}
