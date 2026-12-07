"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { PlinkoRisk } from "@ssot/ssot/encoding";

import { figureOf } from "../../../lib/amount";
import type { OutcomeOf } from "../room/outcome";
import { Felt, Figure, LastResults } from "../table/felt";
import { useSound } from "../table/sound";
import { useHistory, useTable, type TableProps } from "../table/use-table";
import { createDropMotion, type DropMotion } from "./drop-motion";
import { drawBoard, flashPin, PlinkoBoard, type BoardRefs } from "./plinko-board";
import { dropsOf, usePlinkoCopy, type Drop } from "./plinko-copy";
import { PlinkoCups } from "./plinko-cups";
import { bestCup, CUPS, cupMultiplier, plinkoChance, RISKS } from "./plinko-rules";

type PlinkoOutcome = OutcomeOf<"plinko">;
type Marks = { now: number[]; win: number[] };

const NO_MARKS: Marks = { now: [], win: [] };
const NO_COUNTS: readonly number[] = new Array(CUPS).fill(0);

/**
 * The plinko table: the pin board in a well on the felt under the lamp, with what each cup pays
 * printed under it, and the figures, the risk and the last results beside it. The ball rocks in its
 * cradle until the random number arrives, then falls along the bounces the number chose, ball after
 * ball (drop-motion.ts). A net win is paid on the best cup.
 */
export function PlinkoTable({
  risk,
  onRiskChange,
  ...props
}: {
  risk: PlinkoRisk;
  onRiskChange: (risk: PlinkoRisk) => void;
} & TableProps<PlinkoOutcome>) {
  const { houseEdgeBps, locked } = props;
  const copy = usePlinkoCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const riskId = React.useId();
  const cupsRef = React.useRef<HTMLDivElement>(null);
  const boardRefs = React.useRef<BoardRefs>({ svg: null, balls: [], traces: [] });
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useSound();

  const [balls, setBalls] = React.useState(1);
  const [counts, setCounts] = React.useState<readonly number[]>(NO_COUNTS);
  const [marks, setMarks] = React.useState<Marks>(NO_MARKS);
  const [landed, setLanded] = React.useState<Drop[]>([]);
  const [paidCup, setPaidCup] = React.useState<number | null>(null);
  const [history, record] = useHistory<Drop>(10);

  const bps = React.useRef(0);
  bps.current = houseEdgeBps ?? 0;
  const drops = (bet: PlinkoOutcome) => dropsOf(bet, bps.current);
  const paths = (bet: PlinkoOutcome) => drops(bet).map((drop) => drop.bits);

  const table = useTable<PlinkoOutcome, DropMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: cupsRef,
    create: ({ reduced, current, landed, done }) => {
      const motion = createDropMotion({
        reduced,
        events: {
          onPin: (_, r, j) => {
            flashPin(boardRefs.current.svg, r, j);
            sound.engine.current?.pin(r);
          },
          onLand: (i, cup) => {
            const bet = current();
            const drop = bet && drops(bet)[i];
            if (!drop) return;
            setCounts([...motion.counts]);
            setMarks((m) => ({
              now: m.now.includes(cup) ? m.now : [...m.now, cup],
              win: drop.paid && !m.win.includes(cup) ? [...m.win, cup] : m.win
            }));
            setLanded((list) => [...list, drop]);
            record([drop]);
            sound.engine.current?.drop(drop.paid);
            landed(i);
          },
          onDone: done
        }
      });
      return motion;
    },
    draw: (motion) => drawBoard(boardRefs.current, motion),
    clear: () => {
      setBalls(1);
      setCounts(NO_COUNTS);
      setMarks(NO_MARKS);
      setLanded([]);
    },
    show: (bet) => {
      setBalls(bet.rolls.length);
      if (bet.risk !== risk) onRiskChange(bet.risk);
    },
    play: (motion, bet) => motion.play(paths(bet)),
    place: (motion, bet) => {
      motion.place(paths(bet));
      setCounts([...motion.counts]);
      setLanded(drops(bet));
      record(drops(bet));
    },
    // Every cup a ball landed in stays lit; its winning cups glow only when the bet as a whole won,
    // and the chips go to the best of them.
    settle: (bet, win) => {
      const cups = [...new Set(drops(bet).map((drop) => drop.cup))];
      const paying = drops(bet).filter((drop) => drop.paid);
      setMarks({ now: cups, win: win ? [...new Set(paying.map((drop) => drop.cup))] : [] });
      setPaidCup(bestCup(bet.risk, cups));
    }
  });

  // Draw the balls again once React has made their groups.
  const { draw } = table;
  React.useLayoutEffect(() => draw(), [balls, draw]);

  // Changing the risk after a result clears the table for the next bet.
  const chooseRisk = (next: PlinkoRisk) => {
    if (next === risk) return;
    if (table.done || landed.length > 0) {
      table.clear();
      table.rest();
    }
    onRiskChange(next);
  };

  const status: React.ReactNode = table.waiting
    ? t("table.status.waiting")
    : table.round
      ? t("table.ball", table.round)
      : table.playing
        ? t("table.status.falling")
        : table.done && landed.length > 0
          ? copy.fellPrint(landed)
          : locked
            ? ""
            : t("table.status.ready");
  const pays = (cup: number) =>
    houseEdgeBps != null ? cupMultiplier(risk, cup, houseEdgeBps) : null;

  return (
    <Felt
      table={table}
      title={t("table.title")}
      className="[--stage:400px]"
      hush="inset-0 [--hush-at:50%_42%] [--hush-size:44%_52%] @max-[620px]/felt:[--hush-at:50%_46%] @max-[620px]/felt:[--hush-size:70%_40%]"
      figures={
        <>
          <Figure
            label={tt("chance")}
            value={houseEdgeBps != null ? figureOf(plinkoChance(risk, houseEdgeBps)) : null}
            suffix="%"
          />
          <Figure label={t("table.outer")} value={pays(0)} suffix="×" />
          <Figure label={t("table.middle")} value={pays(CUPS >> 1)} suffix="×" />
        </>
      }
      results={
        <LastResults>
          {history.map((item, index) => (
            <li key={item.id} className="flex">
              <span
                data-paid={item.paid || undefined}
                data-latest={index === 0 || undefined}
                className="table-result min-w-11 px-[7px]"
              >
                <span className="sr-only">{t("table.tileLabel", { m: item.multiple })}</span>
                <span aria-hidden="true">{t("table.tile", { m: item.multiple })}</span>
              </span>
            </li>
          ))}
        </LastResults>
      }
      stage={
        <div className="relative z-7">
          <div className="table-well">
            <PlinkoBoard
              refs={boardRefs}
              balls={balls}
              counts={counts}
              now={marks.now}
              win={table.hushed ? NO_MARKS.win : marks.win}
            />
          </div>
          <div ref={cupsRef}>
            <PlinkoCups
              risk={risk}
              houseEdgeBps={houseEdgeBps}
              now={marks.now}
              win={table.hushed ? NO_MARKS.win : marks.win}
              paidCup={table.paid ? paidCup : null}
              paidRef={paidRef}
            />
          </div>
        </div>
      }
      status={status}
      paidRef={paidRef}
    >
      <div
        role="group"
        aria-labelledby={riskId}
        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4"
      >
        <span id={riskId} className="text-note text-print-soft">
          {t("table.risk")}
        </span>
        <div className="table-tabs">
          {RISKS.map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={level === risk}
              aria-label={t("table.riskLabel", { name: t(`table.riskName.${level}`) })}
              disabled={locked}
              onClick={() => chooseRisk(level)}
            >
              {t(`table.riskName.${level}`)}
            </button>
          ))}
        </div>
      </div>
    </Felt>
  );
}
