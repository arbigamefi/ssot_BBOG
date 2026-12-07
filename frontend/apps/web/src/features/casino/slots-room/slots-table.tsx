"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { createReelMotion, type ReelMotion } from "./reel-motion";
import { SlotTrio, spinsOf, useSlotsCopy, type Spin } from "./slots-copy";
import { drawReels, SlotsMachine } from "./slots-machine";
import {
  lineMultiplier,
  lineOf,
  slotsChance,
  slotsMultiple,
  winningReels,
  type SlotsLine
} from "./slots-model";
import { SlotsPaytable } from "./slots-paytable";

type SlotsOutcome = Extract<CasinoOutcome, { kind: "slots" }>;
type Marks = { lit: number[]; hit: SlotsLine | null };

const NO_MARKS: Marks = { lit: [], hit: null };

const marksFor = (symbols: readonly number[]): Marks => {
  const hit = lineOf(slotsMultiple(symbols));
  return { lit: hit ? winningReels(symbols) : [], hit };
};

/**
 * The slots table: the machine set into the felt under the lamp, the top prize, the win chance and
 * the last results beside it, the pay table printed below. The reels spin until the random number
 * arrives, then stop on its symbols, left to right (reel-motion.ts). A net win is paid on the pay
 * table.
 */
export function SlotsTable({
  returnRate,
  ...props
}: {
  /** What comes back on average, 98% at a 2% edge. */
  returnRate: string;
} & TableProps<SlotsOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked } = props;
  const copy = useSlotsCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const historyId = React.useId();
  const blurId = `reel-blur${React.useId().replace(/:/g, "")}`;
  const tableRef = React.useRef<HTMLDivElement>(null);
  const stripRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  const [marks, setMarks] = React.useState<Marks>(NO_MARKS);
  const [landed, setLanded] = React.useState<Spin[]>([]);
  const [history, record] = useHistory<Spin>(12);

  const table = useTable<SlotsOutcome, ReelMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: tableRef,
    create: ({ reduced, current, landed, done }) =>
      createReelMotion({
        reduced,
        events: {
          onStop: (i) => sound.engine.current?.reelStop(i),
          onLand: (index, symbols) => {
            const spin = { symbols, paid: current()?.rolls[index]?.won ?? false };
            setMarks(marksFor(symbols));
            record([spin]);
            setLanded((list) => [...list, spin]);
            landed(index);
          },
          onDone: done
        }
      }),
    draw: (motion) => drawReels(stripRefs.current, motion, blurId),
    hum: (_, speed) => sound.engine.current?.whirr(speed),
    clear: () => {
      setMarks(NO_MARKS);
      setLanded([]);
    },
    play: (motion, bet) => motion.play(bet.rolls.map((roll) => roll.symbols)),
    place: (motion, bet) => {
      const last = bet.rolls.at(-1)!;
      motion.place(last.symbols);
      record(spinsOf(bet));
      setLanded(spinsOf(bet));
      setMarks(marksFor(last.symbols));
    },
    // A net win is paid on the best line of the bet: the reels and the line that made it light up.
    settle: (bet, win) => {
      if (!win) return;
      const best = bet.rolls.reduce((top, roll) => (top.multiplier > roll.multiplier ? top : roll));
      setMarks(marksFor(best.symbols));
    }
  });

  const lastSpin = landed.at(-1);
  const status: React.ReactNode = table.waiting
    ? t("table.status.waiting")
    : table.round
      ? tt("round", table.round)
      : table.done && lastSpin
        ? landed.length > 1
          ? t.rich("table.status.rounds", {
              spin: () => <SlotTrio symbols={lastSpin.symbols} paid={lastSpin.paid} size={20} />,
              paid: landed.filter((spin) => spin.paid).length,
              count: landed.length
            })
          : copy.rolledPrint(landed, "felt")
        : locked
          ? ""
          : t("table.status.ready");
  const size = "text-[32px] @max-[460px]/felt:text-[24px]";

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-[18px] pb-4 max-[720px]:px-3"
      hush="inset-0 [--hush-at:36%_30%] [--hush-size:clamp(240px,44cqi,380px)_clamp(150px,28cqi,250px)] @max-[620px]/felt:[--hush-at:50%_42%]"
      rule={t("table.rule", { rate: houseEdgeRate, back: returnRate })}
      paidRef={paidRef}
      paidFrom="end"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_224px] items-center gap-x-7 gap-y-5 @max-[620px]/felt:grid-cols-1 @max-[620px]/felt:gap-y-3">
        <SlotsMachine
          stripRefs={stripRefs}
          lit={table.hushed ? NO_MARKS.lit : marks.lit}
          blurId={blurId}
        />

        <div className="grid min-w-0 content-center gap-3 @max-[620px]/felt:row-start-1 @max-[620px]/felt:grid-cols-[minmax(0,1fr)_auto] @max-[620px]/felt:items-center @max-[620px]/felt:gap-2">
          <div className="grid grid-cols-[auto_auto] justify-start gap-x-[22px] gap-y-2.5 @max-[620px]/felt:col-span-full @max-[620px]/felt:flex @max-[620px]/felt:flex-wrap @max-[620px]/felt:gap-x-[26px] @max-[620px]/felt:gap-y-1.5">
            <Figure
              label={t("table.top")}
              value={houseEdgeBps == null ? null : lineMultiplier(64, houseEdgeBps)}
              suffix="×"
              size={size}
            />
            <Figure
              label={t("table.chance")}
              value={figureOf(slotsChance())}
              suffix="%"
              size={size}
            />
          </div>
          <NetWin
            table={table}
            className="text-[34px] @max-[620px]/felt:col-span-full @max-[620px]/felt:text-[28px]"
          />
          <p
            aria-hidden="true"
            className="min-h-[1.45em] text-note leading-normal text-print-soft @max-[620px]/felt:col-span-full @max-[460px]/felt:hidden"
          >
            {status}
          </p>
          <div className="grid gap-2 @max-[620px]/felt:grid-cols-[auto_minmax(0,1fr)] @max-[620px]/felt:items-center @max-[620px]/felt:gap-2.5 @max-[460px]/felt:grid-cols-1">
            <p
              id={historyId}
              className="text-note leading-tight text-print-soft @max-[460px]/felt:sr-only"
            >
              {t("table.history")}
            </p>
            <ol
              aria-labelledby={historyId}
              className="m-0 flex list-none flex-wrap gap-1.5 p-0 @max-[620px]/felt:max-h-[30px] @max-[620px]/felt:flex-nowrap @max-[620px]/felt:overflow-hidden"
            >
              {history.length === 0 ? (
                <li className="text-note text-print-faint">{t("table.noHistory")}</li>
              ) : (
                history.map((spin, index) => (
                  <li key={spin.id} className="flex">
                    <SlotTrio
                      symbols={spin.symbols}
                      paid={spin.paid}
                      latest={index === 0}
                      words={copy.words(spin.symbols)}
                    />
                  </li>
                ))
              )}
            </ol>
          </div>
          <div className="flex flex-wrap gap-2">
            <SoundButton
              sound={sound}
              compact="@max-[460px]/felt:h-[30px] @max-[460px]/felt:px-2 @max-[460px]/felt:[&_[data-label]]:sr-only"
            />
          </div>
        </div>
      </div>

      <div ref={tableRef}>
        <SlotsPaytable
          houseEdgeBps={houseEdgeBps}
          hit={table.hushed ? null : marks.hit}
          paidRef={paidRef}
        />
      </div>
    </Felt>
  );
}
