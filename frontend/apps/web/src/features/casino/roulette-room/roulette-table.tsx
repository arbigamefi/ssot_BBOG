"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import { rouletteCoveredNumbers } from "../room/params";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { RouletteBoard, type BoardMarks } from "./roulette-board";
import { PocketBall, useRouletteCopy } from "./roulette-copy";
import { rouletteChance, rouletteMultiplier, winningSpot } from "./roulette-model";
import { drawWheel, RouletteWheel } from "./roulette-wheel";
import { createWheelMotion, type WheelMotion } from "./wheel-motion";

type RouletteOutcome = Extract<CasinoOutcome, { kind: "roulette" }>;
type Landed = { value: number; won: boolean };

/** How long "No more bets" stays over the layout once a bet is placed. */
const CALL_MS = 1_500;
const NO_MARKS: BoardMarks = { dolly: null, hit: false, paid: null };

/**
 * The roulette table: the tilted wheel under the lamp, the bet's figures and the last results
 * beside it, the layout printed below. The ball circles the track until the random number arrives,
 * then drops into that pocket (wheel-motion.ts). A net win is paid on the spot that covered it.
 */
export function RouletteTable({
  spots,
  onSpotsChange,
  ...props
}: {
  spots: readonly string[];
  onSpotsChange: (spots: string[]) => void;
} & TableProps<RouletteOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked } = props;
  const copy = useRouletteCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const boardId = React.useId();
  const historyId = React.useId();
  const boardRef = React.useRef<HTMLDivElement>(null);
  const headRef = React.useRef<SVGGElement>(null);
  const ballRef = React.useRef<SVGGElement>(null);
  const paidRef = React.useRef<HTMLButtonElement>(null);
  const visibleRef = React.useRef(true);
  const sound = useTableSound();

  const [lit, setLit] = React.useState<number | null>(null);
  const [landed, setLanded] = React.useState<Landed[]>([]);
  const [marks, setMarks] = React.useState<BoardMarks>(NO_MARKS);
  const [history, record] = useHistory<{ n: number }>(12);
  const [call, setCall] = React.useState(false);

  const table = useTable<RouletteOutcome, WheelMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: boardRef,
    create: ({ reduced, current, landed, done }) =>
      createWheelMotion({
        reduced,
        events: {
          onDeflect: () => sound.engine.current?.deflect(),
          onClack: () => sound.engine.current?.clack(),
          onPocket: () => sound.engine.current?.pocket(),
          onFret: (n) => sound.engine.current?.fret(n),
          // The pocket lights, the big ball shows, the dolly goes down.
          onLand: (index, value) => {
            const won = current()?.rolls[index]?.won ?? false;
            setLit(value);
            record([{ n: value }]);
            setLanded((list) => [...list, { value, won }]);
            setMarks({ dolly: value, hit: won, paid: null });
            landed(index);
          },
          onDone: done
        }
      }),
    draw: (motion) => drawWheel(headRef.current, ballRef.current, motion),
    hum: (_, speed) => sound.engine.current?.rolling(speed),
    // Between bets the wheel turns while it is on screen.
    active: (motion) => motion.active || (motion.moving && visibleRef.current),
    clear: () => {
      setLanded([]);
      setMarks(NO_MARKS);
    },
    wait: () => setLit(null),
    play: (motion, bet) => {
      setLit(null);
      motion.play(bet.rolls.map((roll) => roll.value));
    },
    place: (motion, bet) => {
      const last = bet.rolls.at(-1)!;
      motion.place(last.value);
      setLit(last.value);
      record(bet.rolls.map((roll) => ({ n: roll.value })));
      setLanded(bet.rolls);
      setMarks({ dolly: last.value, hit: last.won, paid: null });
    },
    // A net win is paid on the spot that covered the last winning number.
    settle: (bet, win) => {
      const value = [...bet.rolls].reverse().find((roll) => roll.won)?.value;
      if (!win || value == null) return;
      setMarks((m) => ({ ...m, paid: winningSpot(spots, value) ?? String(value) }));
    }
  });
  const { feltRef, loop, waiting } = table;

  React.useEffect(() => {
    if (!feltRef.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry?.isIntersecting ?? true;
      if (visibleRef.current) loop();
    });
    observer.observe(feltRef.current);
    return () => observer.disconnect();
  }, [feltRef, loop]);

  // Bets are closed: the croupier's call.
  React.useEffect(() => {
    if (!waiting) return;
    setCall(true);
    const timer = setTimeout(() => setCall(false), CALL_MS);
    return () => {
      clearTimeout(timer);
      setCall(false);
    };
  }, [waiting]);

  // Moving your chips takes the last result's off the layout.
  const change = (next: string[]) => {
    table.unpay();
    setMarks(NO_MARKS);
    onSpotsChange(next);
  };

  const covered = React.useMemo(() => new Set(rouletteCoveredNumbers(spots)), [spots]);
  const k = covered.size;
  const pays =
    houseEdgeBps == null || k === 0 || k >= 37 ? null : rouletteMultiplier(k, houseEdgeBps);
  const status: React.ReactNode = waiting
    ? t("table.status.waiting")
    : table.round
      ? tt("round", table.round)
      : table.done && landed.length > 0
        ? copy.rolledPrint(
            landed.map((roll) => roll.value),
            landed.filter((roll) => roll.won).length,
            "felt"
          )
        : locked
          ? ""
          : k >= 37
            ? t("table.status.all")
            : t("table.status.ready");
  const size = "text-[32px] @max-[460px]/felt:text-[22px]";

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-[18px] pb-4 max-[720px]:px-2 max-[720px]:pt-5"
      hush="inset-0 [--hush-at:38%_28%] [--hush-size:clamp(210px,40cqi,340px)_clamp(190px,38cqi,310px)] @max-[620px]/felt:[--hush-at:50%_22%]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={paidRef}
      paidFrom="end"
      chips="[--chip-size:24px] @max-[460px]/felt:[--chip-size:18px]"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_224px] items-center gap-x-7 gap-y-5 @max-[620px]/felt:grid-cols-1 @max-[620px]/felt:justify-items-center @max-[460px]/felt:gap-2.5">
        <div className="table-wheel relative isolate z-7 aspect-[324/262] w-[min(100%,400px)] justify-self-center max-[720px]:w-[min(100%,330px)]">
          <RouletteWheel headRef={headRef} ballRef={ballRef} lit={lit} />
          <p
            aria-hidden="true"
            className={`absolute top-0 right-0 m-0 transition-[opacity,scale] duration-300 ease-[cubic-bezier(.2,.9,.3,1.3)] ${
              lit == null ? "scale-60 opacity-0" : "scale-100 opacity-100"
            }`}
          >
            {lit == null ? null : (
              <PocketBall
                n={lit}
                size="lg"
                className="size-[68px] font-print text-[32px] @max-[460px]/felt:size-[52px] @max-[460px]/felt:text-[24px]"
              />
            )}
          </p>
        </div>

        <div className="grid min-w-0 content-center gap-3 @max-[620px]/felt:justify-items-center @max-[620px]/felt:text-center @max-[460px]/felt:w-full @max-[460px]/felt:grid-cols-[minmax(0,1fr)_auto] @max-[460px]/felt:items-center @max-[460px]/felt:gap-2 @max-[460px]/felt:text-left">
          <div className="grid grid-cols-[auto_auto] justify-start gap-x-[22px] gap-y-2.5 @max-[620px]/felt:flex @max-[620px]/felt:flex-wrap @max-[620px]/felt:justify-center @max-[620px]/felt:gap-x-6 @max-[620px]/felt:gap-y-2 @max-[620px]/felt:text-left @max-[460px]/felt:col-span-full @max-[460px]/felt:gap-x-[22px] @max-[460px]/felt:gap-y-1">
            <Figure label={t("table.covered")} value={figureOf(String(k))} size={size} />
            <Figure
              label={t("table.chance")}
              value={k === 0 ? null : figureOf(rouletteChance(k))}
              suffix="%"
              size={size}
            />
            <Figure label={t("table.pays")} value={pays} suffix="×" size={size} />
          </div>
          <NetWin
            table={table}
            className="text-[36px] @max-[460px]/felt:col-span-full @max-[460px]/felt:justify-self-center @max-[460px]/felt:text-[26px]"
          />
          <p
            aria-hidden="true"
            className="min-h-[1.45em] text-note leading-normal text-print-soft @max-[460px]/felt:hidden"
          >
            {status}
          </p>
          <div className="grid gap-2 @max-[620px]/felt:justify-items-center @max-[460px]/felt:justify-items-start">
            <p
              id={historyId}
              className="text-note leading-tight text-print-soft @max-[460px]/felt:sr-only"
            >
              {t("table.history")}
            </p>
            <ol
              aria-labelledby={historyId}
              className="m-0 flex list-none flex-wrap gap-[5px] p-0 @max-[620px]/felt:justify-center @max-[460px]/felt:max-h-[26px] @max-[460px]/felt:justify-start @max-[460px]/felt:overflow-hidden"
            >
              {history.length === 0 ? (
                <li className="text-note text-print-faint">{t("table.noHistory")}</li>
              ) : (
                history.map(({ id, n }, index) => (
                  <li key={id} className="flex">
                    <PocketBall
                      n={n}
                      latest={index === 0}
                      words={copy.words(n)}
                      className="size-[26px] text-[12px]"
                    />
                  </li>
                ))
              )}
            </ol>
          </div>
          <div className="flex flex-wrap gap-2 @max-[620px]/felt:justify-center @max-[460px]/felt:flex-nowrap">
            <button
              type="button"
              disabled={locked || k === 0}
              onClick={() => change([])}
              className="h-8 rounded-full border border-print-faint px-3.5 text-note text-print-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper disabled:opacity-40 @max-[460px]/felt:h-[30px] @max-[460px]/felt:px-2.5 @max-[460px]/felt:text-[12px]"
            >
              {t("table.clear")}
            </button>
            <SoundButton
              sound={sound}
              compact="@max-[460px]/felt:h-[30px] @max-[460px]/felt:px-2 @max-[460px]/felt:[&_[data-label]]:sr-only"
            />
          </div>
        </div>
      </div>

      <span id={boardId} className="sr-only">
        {t("table.board")}
      </span>
      <div ref={boardRef}>
        <RouletteBoard
          spots={spots}
          covered={covered}
          locked={locked}
          // Won and lost look the same until the lights come back up.
          marks={table.hushed ? { ...marks, hit: false } : marks}
          call={call}
          paidRef={paidRef}
          onToggle={(key) =>
            change(spots.includes(key) ? spots.filter((spot) => spot !== key) : [...spots, key])
          }
          titleId={boardId}
        />
      </div>
    </Felt>
  );
}
