"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../../lib/amount";
import type { OutcomeOf } from "../room/outcome";
import { Felt, FeltButton, Figure, LastResults } from "../table/felt";
import { useSound } from "../table/sound";
import { useHistory, useTable, type TableProps } from "../table/use-table";
import { createBlowerMotion, type BlowerMotion } from "./blower-motion";
import { drawBlower, KenoBlower, markBall } from "./keno-blower";
import { KenoBoard } from "./keno-board";
import { drawsOf, useKenoCopy, type Draw } from "./keno-copy";
import { bestHits, hitMultiplier, kenoChance, quickPick } from "./keno-rules";
import { KenoPaystrip } from "./keno-paystrip";

type KenoOutcome = OutcomeOf<"keno">;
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
  const { houseEdgeBps, locked, outcome } = props;
  const copy = useKenoCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const stripRef = React.useRef<HTMLDivElement>(null);
  const ballRefs = React.useRef<Array<SVGGElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useSound();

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

  return (
    <Felt
      table={table}
      title={t("table.title")}
      className="[--stage:380px] @max-[460px]/felt:[--stage:284px]"
      hush="inset-0 [--hush-at:50%_34%] [--hush-size:52%_42%] @max-[620px]/felt:[--hush-at:50%_42%] @max-[620px]/felt:[--hush-size:70%_38%]"
      figures={
        <>
          <Figure
            label={tt("chance")}
            value={known ? figureOf(kenoChance(picked, houseEdgeBps)) : null}
            suffix="%"
          />
          <Figure
            label={t("table.top")}
            value={known ? hitMultiplier(picked, picked, houseEdgeBps) : null}
            suffix="×"
          />
          <Figure label={t("table.picked")} value={figureOf(String(picked))} />
        </>
      }
      results={
        <LastResults>
          {history.map((item, index) => (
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
          ))}
        </LastResults>
      }
      stage={
        <div className="relative z-7">
          <KenoBlower ballRefs={ballRefs} mixing={mixing} />
        </div>
      }
      status={hint || status}
      action={
        <div className="flex gap-2">
          {picked > 0 ? (
            <FeltButton disabled={locked} onClick={() => changePicks([])}>
              {t("table.clear")}
            </FeltButton>
          ) : null}
          <FeltButton disabled={locked} onClick={() => changePicks(quickPick(picks))}>
            {t("table.quickPick")}
          </FeltButton>
        </div>
      }
      paidRef={paidRef}
    >
      <p aria-live="polite" className="sr-only">
        {hint}
      </p>
      <div className="relative z-7">
        <KenoBoard
          picks={picks}
          onPicksChange={changePicks}
          locked={locked}
          drawn={marks.drawn}
          hits={marks.hits}
          onFull={() => setHint(t("table.status.full"))}
        />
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
