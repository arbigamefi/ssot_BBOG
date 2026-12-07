"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../../lib/amount";
import type { OutcomeOf } from "../room/outcome";
import { Felt, Figure, LastResults } from "../table/felt";
import { useSound } from "../table/sound";
import { useHistory, useTable, type TableProps } from "../table/use-table";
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
} from "./slots-rules";
import { SlotsPaytable } from "./slots-paytable";

type SlotsOutcome = OutcomeOf<"slots">;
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
export function SlotsTable(props: TableProps<SlotsOutcome>) {
  const { houseEdgeBps, locked } = props;
  const copy = useSlotsCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const blurId = `reel-blur${React.useId().replace(/:/g, "")}`;
  const tableRef = React.useRef<HTMLDivElement>(null);
  const stripRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useSound();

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

  return (
    <Felt
      table={table}
      title={t("table.title")}
      className="[--stage:400px]"
      hush="inset-0 [--hush-at:50%_32%] [--hush-size:clamp(240px,44cqi,380px)_clamp(150px,28cqi,250px)] @max-[620px]/felt:[--hush-at:50%_42%]"
      figures={
        <>
          <Figure label={tt("chance")} value={figureOf(slotsChance())} suffix="%" />
          <Figure
            label={t("table.top")}
            value={houseEdgeBps == null ? null : lineMultiplier(64, houseEdgeBps)}
            suffix="×"
          />
        </>
      }
      results={
        <LastResults>
          {history.map((spin, index) => (
            <li key={spin.id} className="flex">
              <SlotTrio
                symbols={spin.symbols}
                paid={spin.paid}
                latest={index === 0}
                words={copy.words(spin.symbols)}
              />
            </li>
          ))}
        </LastResults>
      }
      stage={
        <SlotsMachine
          stripRefs={stripRefs}
          lit={table.hushed ? NO_MARKS.lit : marks.lit}
          blurId={blurId}
        />
      }
      status={status}
      paidRef={paidRef}
      paidFrom="end"
    >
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
