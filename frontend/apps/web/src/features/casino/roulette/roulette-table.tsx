"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf } from "../../../lib/amount";
import type { OutcomeOf } from "../room/outcome";
import { Felt, FeltButton, Figure, LastResults } from "../table/felt";
import { useSound } from "../table/sound";
import { useHistory, useTable, type TableProps } from "../table/use-table";
import { RouletteBoard, type BoardMarks } from "./roulette-board";
import { PocketBall, useRouletteCopy } from "./roulette-copy";
import { coveredNumbers, rouletteChance, rouletteMultiplier, winningSpot } from "./roulette-rules";
import { drawWheel, RouletteWheel } from "./roulette-wheel";
import { createWheelMotion, type WheelMotion } from "./wheel-motion";

type RouletteOutcome = OutcomeOf<"roulette">;
type Landed = { value: number; won: boolean };

/** How long "No more bets" stays over the layout once a bet is placed. */
const CALL_MS = 1_500;
const NO_MARKS: BoardMarks = { dolly: null, hit: false, paid: null };

/**
 * The roulette table: the tilted wheel under the lamp, the layout printed below. The ball circles the track until the random number arrives,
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
  const { houseEdgeBps, locked } = props;
  const copy = useRouletteCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const boardId = React.useId();
  const boardRef = React.useRef<HTMLDivElement>(null);
  const headRef = React.useRef<SVGGElement>(null);
  const ballRef = React.useRef<SVGGElement>(null);
  const paidRef = React.useRef<HTMLButtonElement>(null);
  const visibleRef = React.useRef(true);
  const sound = useSound();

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

  const covered = React.useMemo(() => new Set(coveredNumbers(spots)), [spots]);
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

  return (
    <Felt
      table={table}
      title={t("table.title")}
      className="[--stage:370px] @max-[460px]/felt:[--stage:300px]"
      hush="inset-0 [--hush-at:50%_31%] [--hush-size:clamp(210px,40cqi,340px)_clamp(190px,38cqi,310px)] @max-[620px]/felt:[--hush-at:50%_32%]"
      figures={
        <>
          <Figure
            label={tt("chance")}
            value={k === 0 ? null : figureOf(rouletteChance(k))}
            suffix="%"
          />
          <Figure label={tt("pays")} value={pays} suffix="×" />
          <Figure label={t("table.covered")} value={figureOf(String(k))} />
        </>
      }
      results={
        <LastResults>
          {history.map(({ id, n }, index) => (
            <li key={id} className="flex">
              <PocketBall
                n={n}
                latest={index === 0}
                words={copy.words(n)}
                className="size-[26px] text-[12px]"
              />
            </li>
          ))}
        </LastResults>
      }
      stage={
        <div className="table-wheel relative isolate z-7 aspect-[324/262] w-full">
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
      }
      status={status}
      action={
        <FeltButton disabled={locked || k === 0} onClick={() => change([])}>
          {t("table.clear")}
        </FeltButton>
      }
      paidRef={paidRef}
      paidFrom="end"
      chips="[--chip-size:24px] @max-[460px]/felt:[--chip-size:18px]"
    >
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
