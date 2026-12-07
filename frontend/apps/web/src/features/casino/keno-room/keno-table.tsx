"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { createBlowerMotion, type BlowerMotion } from "./blower-motion";
import { drawBlower, KenoBlower, markBall } from "./keno-blower";
import { KenoBoard } from "./keno-board";
import { drawsOf, useKenoCopy, type Draw } from "./keno-copy";
import { bestHits, hitMultiplier, kenoChance } from "./keno-model";
import { KenoPaystrip } from "./keno-paystrip";

type KenoOutcome = Extract<CasinoOutcome, { kind: "keno" }>;
type Marks = { drawn: number[]; hits: number[]; now: { hits: number; win: boolean } | null };

const NO_MARKS: Marks = { drawn: [], hits: [], now: null };

/**
 * The keno table: the blower set on the felt under the lamp, the figures, the board and the last
 * results beside it, and the pay strip printed under both. The balls tumble until the random number
 * arrives, then each round's five are drawn into the rack and marked on the board as they land
 * (blower-motion.ts). A net win is paid on the pay strip.
 */
export function KenoTable({
  picks,
  onPicksChange,
  ...props
}: {
  picks: readonly number[];
  onPicksChange: (picks: number[]) => void;
} & TableProps<KenoOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked, outcome } = props;
  const copy = useKenoCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const historyId = React.useId();
  const stripRef = React.useRef<HTMLDivElement>(null);
  const ballRefs = React.useRef<Array<SVGGElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  const [marks, setMarks] = React.useState<Marks>(NO_MARKS);
  const [landed, setLanded] = React.useState<Draw[]>([]);
  const [mixing, setMixing] = React.useState(false);
  const [hint, setHint] = React.useState("");
  const [history, record] = useHistory<Draw & { picked: number }>(10);

  const bps = React.useRef(0);
  bps.current = houseEdgeBps ?? 0;
  const draws = (bet: KenoOutcome) =>
    drawsOf(bet, bps.current).map((draw) => ({ ...draw, picked: bet.pickedNumbers.length }));

  /** Clear the board's and the balls' marks. */
  const unmark = () => {
    for (let n = 1; n <= 15; n++) markBall(ballRefs.current, n, false);
    setMarks(NO_MARKS);
  };

  const table = useTable<KenoOutcome, BlowerMotion>(props, {
    rounds: (bet) => bet.draws.length,
    inView: stripRef,
    create: ({ reduced, current, landed, done }) =>
      createBlowerMotion({
        reduced,
        events: {
          onRound: (index) => {
            unmark();
            landed(index - 1);
          },
          onLand: (_, __, n) => {
            const hit = current()?.pickedNumbers.includes(n) ?? false;
            markBall(ballRefs.current, n, hit);
            setMarks((m) => ({
              ...m,
              drawn: [...m.drawn, n],
              hits: hit ? [...m.hits, n] : m.hits
            }));
            sound.engine.current?.drop(hit);
          },
          onRoundDone: (index) => {
            const bet = current();
            const draw = bet && draws(bet)[index];
            if (!draw) return;
            setMarks((m) => ({ ...m, now: { hits: draw.hits, win: draw.paid } }));
            record([draw]);
            setLanded((list) => [...list, draw]);
          },
          onDone: done,
          onKnock: (strength) => sound.engine.current?.knock(strength)
        }
      }),
    draw: (motion) => drawBlower(ballRefs.current, motion),
    // The air is heard, and the blower lit, while it blows.
    hum: (motion) => {
      setMixing(motion.waiting);
      sound.engine.current?.air(motion.waiting ? 1 : 0);
    },
    clear: () => {
      unmark();
      setLanded([]);
      setHint("");
    },
    play: (motion, bet) => motion.play(bet.draws.map((draw) => draw.numbers)),
    place: (motion, bet) => {
      const last = draws(bet).at(-1)!;
      const hits = last.numbers.filter((n) => bet.pickedNumbers.includes(n));
      motion.place(last.numbers);
      for (const n of last.numbers) markBall(ballRefs.current, n, hits.includes(n));
      record(draws(bet));
      setLanded(draws(bet));
      setMarks({ drawn: [...last.numbers], hits, now: { hits: last.hits, win: last.paid } });
      if (picks.length === 0) onPicksChange([...bet.pickedNumbers]);
    },
    // A net win is paid onto the best number of hits of the bet; its column lights.
    settle: (bet, win) => {
      if (!win) return;
      const hits = bestHits(
        bet.pickedNumbers.length,
        bet.draws.map((draw) => draw.hits)
      );
      setMarks((m) => ({ ...m, now: { hits, win: true } }));
    }
  });

  // Changing the picks after a result clears the table for the next bet.
  const changePicks = (next: number[]) => {
    setHint("");
    if (table.done || marks.drawn.length > 0) table.clear();
    onPicksChange(next);
  };

  const picked = picks.length;
  const known = picked > 0 && houseEdgeBps != null;
  const status: React.ReactNode = table.waiting
    ? t("table.status.waiting")
    : table.round
      ? tt("round", table.round)
      : table.done && landed.length > 0
        ? copy.drewPrint(landed, outcome?.pickedNumbers ?? picks, "felt")
        : locked || picked > 0
          ? ""
          : t("table.status.ready");
  const size = "text-[26px] @max-[620px]/felt:text-[30px] @max-[460px]/felt:text-[22px]";

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-7 pb-4 max-[720px]:px-3 max-[720px]:pt-[18px]"
      hush="inset-0 [--hush-at:44%_38%] [--hush-size:52%_42%] @max-[620px]/felt:[--hush-at:50%_48%] @max-[620px]/felt:[--hush-size:70%_38%]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={paidRef}
    >
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start gap-x-6 gap-y-3.5 [grid-template-areas:'blower_top'_'blower_right'] @max-[620px]/felt:grid-cols-1 @max-[620px]/felt:[grid-template-areas:'top'_'blower'_'right'] @max-[460px]/felt:gap-2.5">
        <div className="grid min-w-0 content-start gap-1.5 [grid-area:top] @max-[620px]/felt:flex @max-[620px]/felt:flex-wrap @max-[620px]/felt:justify-between @max-[620px]/felt:gap-x-6 @max-[620px]/felt:gap-y-2">
          <div className="flex flex-nowrap gap-x-[18px] gap-y-2 @max-[460px]/felt:gap-x-5">
            <Figure label={t("table.picked")} value={figureOf(String(picked))} size={size} />
            <Figure
              label={t("table.chance")}
              value={known ? figureOf(kenoChance(picked, houseEdgeBps)) : null}
              suffix="%"
              size={size}
            />
            <Figure
              label={t("table.top")}
              value={known ? hitMultiplier(picked, picked, houseEdgeBps) : null}
              suffix="×"
              size={size}
            />
          </div>
          <div className="grid min-w-0 justify-items-start gap-1.5 @max-[460px]/felt:hidden">
            <NetWin table={table} className="text-[34px] @max-[620px]/felt:text-[28px]" />
            <p
              aria-hidden="true"
              className="min-h-[1.45em] max-w-[22em] text-note leading-normal text-print-soft"
            >
              {status}
            </p>
          </div>
        </div>

        <div className="relative z-7 self-center [grid-area:blower] @max-[620px]/felt:w-full @max-[620px]/felt:max-w-[420px] @max-[620px]/felt:justify-self-center @max-[460px]/felt:max-w-[284px]">
          <KenoBlower ballRefs={ballRefs} mixing={mixing} />
        </div>

        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 [grid-area:right] @max-[620px]/felt:w-full @max-[620px]/felt:max-w-[440px] @max-[620px]/felt:justify-self-center">
          <div className="relative z-7 col-span-full">
            <KenoBoard
              picks={picks}
              onPicksChange={changePicks}
              locked={locked}
              drawn={marks.drawn}
              hits={marks.hits}
              onFull={() => setHint(t("table.status.full"))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={locked || picked === 0}
              onClick={() => changePicks([])}
              className="h-8 rounded-full border border-print-faint bg-transparent px-3 text-note text-print-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper disabled:cursor-default disabled:opacity-40 @max-[460px]/felt:h-[30px] @max-[460px]/felt:px-2.5 @max-[460px]/felt:text-[12px]"
            >
              {t("table.clear")}
            </button>
            <SoundButton
              sound={sound}
              compact="w-8 justify-center px-0! [&_[data-label]]:sr-only @max-[460px]/felt:size-[30px]"
            />
          </div>
          <div className="min-w-0">
            <p id={historyId} className="sr-only">
              {t("table.history")}
            </p>
            <ol
              aria-labelledby={historyId}
              className="m-0 flex max-h-[30px] list-none flex-nowrap gap-1.5 overflow-hidden p-0"
            >
              {history.length === 0 ? (
                <li className="text-note whitespace-nowrap text-print-soft">
                  {t("table.noHistory")}
                </li>
              ) : (
                history.map((item, index) => (
                  <li key={item.id} className="flex">
                    <span
                      data-paid={item.paid || undefined}
                      data-latest={index === 0 || undefined}
                      className="table-result"
                    >
                      <span className="sr-only">
                        {t("table.tileLabel", { hits: item.hits, picked: item.picked })}
                      </span>
                      <span aria-hidden="true">
                        {t("table.tile", { hits: item.hits, picked: item.picked })}
                      </span>
                    </span>
                  </li>
                ))
              )}
            </ol>
          </div>
          <p
            aria-live="polite"
            className="col-span-full min-h-[1.4em] text-note leading-snug text-print-soft empty:hidden"
          >
            {hint}
          </p>
        </div>
      </div>

      <div ref={stripRef}>
        <KenoPaystrip
          picked={outcome && table.done ? outcome.pickedNumbers.length : picked}
          houseEdgeBps={houseEdgeBps}
          now={marks.now && table.hushed ? { ...marks.now, win: false } : marks.now}
          paidRef={paidRef}
        />
      </div>
    </Felt>
  );
}
