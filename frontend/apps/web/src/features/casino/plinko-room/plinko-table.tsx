"use client";

import * as React from "react";
import type { PlinkoRisk } from "@ssot/ssot/encoding";

import { figureOf } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import { Felt, Figure, figureLabel, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { createDropMotion, CUPS, type DropMotion } from "./drop-motion";
import { drawBoard, flashPin, PlinkoBoard, type BoardRefs } from "./plinko-board";
import { dropsOf, usePlinkoCopy, type Drop } from "./plinko-copy";
import { PlinkoCups } from "./plinko-cups";
import { bestCup, cupMultiplier, plinkoChance, RISKS } from "./plinko-model";

type PlinkoOutcome = Extract<CasinoOutcome, { kind: "plinko" }>;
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
  const { houseEdgeBps, houseEdgeRate, locked } = props;
  const copy = usePlinkoCopy();
  const { t } = copy;
  const riskId = React.useId();
  const historyId = React.useId();
  const cupsRef = React.useRef<HTMLDivElement>(null);
  const boardRefs = React.useRef<BoardRefs>({ svg: null, balls: [], traces: [] });
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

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
  React.useLayoutEffect(table.draw, [balls, table.draw]);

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
  const size = "text-[24px] @max-[620px]/felt:text-[26px] @max-[460px]/felt:text-[22px]";

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-7 pb-4 max-[720px]:px-3 max-[720px]:pt-[18px]"
      hush="inset-0 [--hush-at:34%_46%] [--hush-size:44%_52%] @max-[620px]/felt:[--hush-at:50%_52%] @max-[620px]/felt:[--hush-size:70%_40%]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={paidRef}
    >
      <div className="grid grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] items-start gap-x-[22px] gap-y-4 [grid-template-areas:'board_head'_'board_foot'] @max-[620px]/felt:grid-cols-1 @max-[620px]/felt:gap-3.5 @max-[620px]/felt:[grid-template-areas:'head'_'board'_'foot']">
        <div className="grid min-w-0 gap-4 [grid-area:head] @max-[460px]/felt:gap-2.5">
          <div className="grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-2.5 @max-[620px]/felt:flex @max-[620px]/felt:flex-wrap @max-[620px]/felt:gap-x-6 @max-[620px]/felt:gap-y-1.5 @max-[460px]/felt:flex-nowrap @max-[460px]/felt:gap-x-[18px]">
            <Figure
              label={t("table.chance")}
              value={houseEdgeBps != null ? figureOf(plinkoChance(risk, houseEdgeBps)) : null}
              suffix="%"
              size={size}
              className="col-span-full gap-2 @max-[460px]/felt:gap-1"
            />
            <Figure label={t("table.outer")} value={pays(0)} suffix="×" size={size} />
            <Figure label={t("table.middle")} value={pays(CUPS >> 1)} suffix="×" size={size} />
          </div>
          <div
            role="group"
            aria-labelledby={riskId}
            className="grid gap-2 @max-[460px]/felt:grid-cols-[auto_minmax(0,1fr)] @max-[460px]/felt:items-center @max-[460px]/felt:gap-2.5"
          >
            <p id={riskId} className={figureLabel}>
              {t("table.risk")}
            </p>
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
        </div>

        <div className="relative z-7 min-w-0 [grid-area:board] @max-[620px]/felt:w-full @max-[620px]/felt:max-w-[440px] @max-[620px]/felt:justify-self-center">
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

        <div className="grid min-w-0 gap-2.5 [grid-area:foot]">
          <NetWin
            table={table}
            className="text-[34px] @max-[620px]/felt:text-[28px] @max-[460px]/felt:hidden"
          />
          <p
            aria-hidden="true"
            className="min-h-[1.45em] max-w-[22em] text-note leading-normal text-print-soft @max-[460px]/felt:hidden"
          >
            {status}
          </p>
          <div className="flex min-w-0 items-center gap-2.5">
            <SoundButton
              sound={sound}
              compact="w-8 flex-none justify-center px-0! [&_[data-label]]:sr-only @max-[460px]/felt:size-[30px]"
            />
            <div className="min-w-0">
              <p id={historyId} className="sr-only">
                {t("table.history")}
              </p>
              <ol
                aria-labelledby={historyId}
                className="m-0 flex max-h-[30px] list-none flex-wrap gap-x-1.5 gap-y-2 overflow-hidden p-0"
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
                        className="table-result min-w-11 px-[7px]"
                      >
                        <span className="sr-only">
                          {t("table.tileLabel", { m: item.multiple })}
                        </span>
                        <span aria-hidden="true">{t("table.tile", { m: item.multiple })}</span>
                      </span>
                    </li>
                  ))
                )}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </Felt>
  );
}
