"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { formatList } from "../../receipt/outcome";
import { PrintedFigure } from "../../receipt/printed-figure";
import { figureText } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import { diceTargetBounds, type DiceDirection } from "../room/payouts";
import { Felt, NetWin } from "../table-room/felt";
import { reducedMotion, SoundButton, useTableSound } from "../table-room/table-controls";
import { useTable, type TableProps } from "../table-room/use-table";
import { at, createBallMotion, numberAt, type BallMotion } from "./ball-motion";
import { diceMultiplier, diceWinRange, diceWins } from "./dice-model";

type DiceOutcome = Extract<CasinoOutcome, { kind: "dice" }>;
type Pin = { value: number; won: boolean };

/** The lane's padding: the scale runs from 6px in from each end. */
const INSET = 6;
const TICKS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
/** Where a number or the line sits along the lane, as CSS. */
const along = (fraction: number) => `calc(${INSET}px + ${fraction} * (100% - ${2 * INSET}px))`;

/**
 * The dice table: indigo felt in a padded rail under one lamp, the layout printed on it, an ivory
 * ball in a carved lane. The ball rolls back and forth until the random number arrives, then rolls
 * to it (ball-motion.ts). A net win is paid on the side you chose.
 */
export function DiceTable({
  direction,
  line,
  onDirectionChange,
  onLineChange,
  ...props
}: {
  direction: DiceDirection;
  line: number;
  onDirectionChange: (direction: DiceDirection) => void;
  onLineChange: (line: number) => void;
} & TableProps<DiceOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked } = props;
  const t = useTranslations("casino.dice");
  const tt = useTranslations("casino.table");
  const locale = useLocale();
  const grooveRef = React.useRef<HTMLDivElement>(null);
  const ballRef = React.useRef<HTMLDivElement>(null);
  const markRef = React.useRef<HTMLElement>(null);
  const readoutRef = React.useRef<HTMLDivElement>(null);
  const spotlightRef = React.useRef<HTMLDivElement>(null);
  const numberRef = React.useRef<HTMLSpanElement>(null);
  const spotRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  const [pins, setPins] = React.useState<Pin[]>([]);
  const [landed, setLanded] = React.useState<number | null>(null);
  const [shown, setShown] = React.useState(false);

  const wins = diceWins(direction, line);
  const [from, to] = diceWinRange(direction, line);
  const [lo, hi] = diceTargetBounds(direction);
  const pays = houseEdgeBps == null ? null : diceMultiplier(wins, houseEdgeBps);

  // Draw the ball and the number under it.
  const draw = (motion: BallMotion) => {
    const groove = grooveRef.current;
    const ball = ballRef.current;
    const readout = readoutRef.current;
    if (!groove || !ball || !readout) return;
    const width = groove.clientWidth;
    const size = ball.offsetWidth;
    const centre = INSET + motion.x * (width - 2 * INSET);
    ball.style.transform = `translateX(${centre - size / 2}px)`;
    // The lamp follows the ball while it is all that is lit.
    const felt = groove.closest("section");
    if (spotlightRef.current && felt) {
      const left = groove.getBoundingClientRect().left - felt.getBoundingClientRect().left;
      const x = left - felt.clientLeft + centre - felt.clientWidth / 2;
      spotlightRef.current.style.transform = `translateX(${x}px)`;
    }
    if (markRef.current && size)
      markRef.current.style.transform = `rotate(${centre / (size / 2)}rad)`;
    if (numberRef.current && !readout.hasAttribute("data-landed")) {
      numberRef.current.textContent = String(numberAt(motion.x));
    }
    const rw = readout.offsetWidth;
    readout.style.transform = `translateX(${Math.max(0, Math.min(width - rw, centre - rw / 2))}px)`;
  };

  const table = useTable<DiceOutcome, BallMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    create: ({ reduced, current, landed, done }) =>
      createBallMotion({
        reduced,
        events: {
          onBounce: () => sound.engine.current?.bounce(),
          onNext: () => setLanded(null),
          onLand: (k, value) => {
            sound.engine.current?.land();
            setLanded(value);
            setPins((list) => [...list, { value, won: current()?.rolls[k]?.won ?? false }]);
            landed(k);
          },
          onDone: done
        }
      }),
    draw,
    hum: (_, speed) => sound.engine.current?.rolling(speed),
    clear: () => setPins([]),
    wait: () => {
      setLanded(null);
      setShown(!reducedMotion());
    },
    show: () => {
      setLanded(null);
      setShown(true);
    },
    play: (motion, bet) => motion.play(bet.rolls.map((roll) => roll.value)),
    place: (motion, bet) => {
      const last = bet.rolls.at(-1)!;
      motion.place(last.value);
      setLanded(last.value);
      setPins(bet.rolls);
    }
  });

  React.useEffect(() => {
    window.addEventListener("resize", table.draw);
    return () => window.removeEventListener("resize", table.draw);
  }, [table.draw]);

  // Dragging the line along the lane.
  const dragging = React.useRef(false);
  const lineAt = (clientX: number) => {
    const box = grooveRef.current?.getBoundingClientRect();
    if (!box) return line;
    return ((clientX - box.left - INSET) / (box.width - 2 * INSET)) * 100;
  };
  const setLine = (value: number) => {
    const next = Math.max(lo, Math.min(hi, Math.round(value)));
    if (next !== line) onLineChange(next);
  };
  const rangeRef = React.useRef<HTMLInputElement>(null);
  const drag = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (locked) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setLine(lineAt(event.clientX));
      rangeRef.current?.focus({ preventScroll: true });
      event.preventDefault();
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (dragging.current) setLine(lineAt(event.clientX));
    },
    onPointerUp: () => {
      dragging.current = false;
    },
    onPointerCancel: () => {
      dragging.current = false;
    }
  };

  const status = table.waiting
    ? t("table.status.waiting")
    : table.round
      ? tt("round", table.round)
      : table.done && pins.length > 0
        ? pins.length > 1
          ? t("receipt.rolledRounds", {
              rolls: formatList(
                locale,
                pins.map((pin) => pin.value)
              ),
              won: pins.filter((pin) => pin.won).length,
              count: pins.length
            })
          : t("receipt.rolled", { rolls: String(pins[0]!.value) })
        : locked
          ? ""
          : t("table.status.ready");

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-11 pt-9 pb-7 max-[720px]:px-[18px] max-[720px]:pt-[22px] max-[720px]:pb-[18px]"
      hush="inset-y-0 left-[-100%] w-[300%] [--hush-at:50%_46%] [--hush-size:clamp(150px,24cqi,230px)_clamp(150px,46cqi,260px)]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={spotRef}
      ruleClassName="mt-[22px] max-[720px]:mt-4"
      hushRef={spotlightRef}
    >
      <div className="flex items-start gap-x-14 gap-y-3 @max-[640px]/felt:flex-wrap @max-[640px]/felt:gap-x-8 @max-[640px]/felt:gap-y-2">
        <p className="grid gap-2">
          <span className="text-note leading-tight text-print-soft">{t("table.chance")}</span>
          <span className="font-print text-[clamp(40px,9cqi,64px)] leading-none font-extrabold text-print">
            {wins}%
          </span>
        </p>
        <p className="grid gap-2">
          <span className="text-note leading-tight text-print-soft">{t("table.pays")}</span>
          <span className="text-[clamp(40px,9cqi,64px)] leading-none text-print">
            {pays ? <PrintedFigure value={pays} suffix="×" /> : "—"}
          </span>
        </p>
        <div className="ml-auto grid justify-items-end gap-2.5 text-right @max-[640px]/felt:ml-0 @max-[640px]/felt:basis-full @max-[640px]/felt:justify-items-start @max-[640px]/felt:gap-1.5 @max-[640px]/felt:text-left">
          <SoundButton
            sound={sound}
            compact="@max-[640px]/felt:absolute @max-[640px]/felt:top-3.5 @max-[640px]/felt:right-3.5 @max-[640px]/felt:pr-2.5 @max-[640px]/felt:[&_[data-label]]:sr-only"
          />
          <NetWin table={table} className="text-[44px] @max-[640px]/felt:text-[32px]" />
          <p aria-hidden="true" className="min-h-[1.45em] text-note text-print-soft">
            {status}
          </p>
        </div>
      </div>

      <div className="group/lane relative mt-9 touch-pan-y pt-(--lane-top) select-none max-[720px]:mt-[18px]">
        <div
          ref={readoutRef}
          aria-hidden="true"
          data-landed={landed != null || undefined}
          className={`table-readout absolute top-0 left-0 z-4 grid h-[54px] min-w-[72px] place-items-center px-3 font-print text-[42px] leading-none font-extrabold text-print tabular-nums max-[720px]:h-11 max-[720px]:min-w-14 max-[720px]:text-[32px] ${
            shown ? "" : "opacity-0"
          }`}
        >
          <span
            key={landed ?? "rolling"}
            ref={numberRef}
            className={landed != null ? "motion-safe:animate-settle" : undefined}
          >
            {landed ?? numberAt(table.motionRef.current?.x ?? at(1))}
          </span>
        </div>
        <div
          ref={grooveRef}
          {...drag}
          className={`table-groove relative ${locked ? "cursor-default" : "cursor-ew-resize"}`}
        >
          <div
            aria-hidden="true"
            className={`table-zone absolute inset-y-1.5 ${table.paid ? "brightness-130 motion-safe:animate-print-glow" : ""}`}
            style={
              direction === "under"
                ? { left: INSET, width: `calc(${line / 100} * (100% - ${2 * INSET}px))` }
                : { left: along(line / 100), right: INSET }
            }
          />
          <div aria-hidden="true">
            {pins.map((pin, k) => (
              <i
                key={k}
                className={`absolute -bottom-[13px] z-2 -ml-[4.5px] size-[9px] rounded-full border-[1.5px] border-print ${
                  pin.won ? "bg-print" : ""
                }`}
                style={{ left: along(at(pin.value)) }}
              />
            ))}
          </div>
          <div
            ref={ballRef}
            aria-hidden="true"
            className="table-ball absolute top-[calc((var(--groove-size)-var(--ball-size))/2)] left-0 z-3 will-change-transform"
          >
            <i ref={markRef} className="table-ball-mark absolute inset-0" />
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[calc(var(--lane-top)-10px)] z-2 h-[calc(var(--groove-size)+34px)] -translate-x-px border-l-2 border-dashed border-print"
          style={{ left: along(line / 100) }}
        >
          <span
            {...drag}
            className={`table-puck pointer-events-auto absolute -bottom-6 left-0 grid size-12 -translate-x-1/2 touch-none place-items-center text-body font-extrabold tabular-nums max-[720px]:-bottom-[22px] max-[720px]:size-11 max-[720px]:text-note ${
              locked ? "cursor-default" : "cursor-ew-resize"
            } outline-offset-3 outline-paper group-has-[input:focus-visible]/lane:outline-2`}
          >
            {line}
          </span>
        </div>
        <div aria-hidden="true" className="relative mx-1.5 h-[60px]">
          <div className="table-ticks absolute inset-x-0 top-2 h-2.5" />
          {TICKS.map((tick, k) => (
            <span
              key={tick}
              className={`absolute top-[26px] text-note leading-none text-print-soft tabular-nums ${
                k === 0 ? "" : k === TICKS.length - 1 ? "-translate-x-full" : "-translate-x-1/2"
              } ${tick === 1 || tick === 50 || tick === 100 ? "" : "max-[720px]:hidden"}`}
              style={{ left: k === 0 ? 0 : `${tick}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <input
          ref={rangeRef}
          type="range"
          min={lo}
          max={hi}
          step={1}
          value={line}
          disabled={locked}
          aria-label={t("table.line")}
          aria-valuetext={t("table.valueText", {
            from,
            to,
            chance: wins,
            pays: pays ? figureText(pays) : "—"
          })}
          onChange={(event) => setLine(Number(event.target.value))}
          className="sr-only"
        />
      </div>

      <fieldset className="mt-2 grid grid-cols-2 gap-5 max-[720px]:gap-3" disabled={locked}>
        <legend className="sr-only">{t("table.side")}</legend>
        {(["under", "over"] as const).map((side) => {
          const chosen = direction === side;
          const [a, b] = side === "under" ? [1, line] : [line + 1, 100];
          return (
            <label key={side} className="relative">
              <input
                type="radio"
                name="dice-side"
                value={side}
                checked={chosen}
                onChange={() => onDirectionChange(side)}
                className="peer absolute inset-0 z-2 m-0 cursor-pointer opacity-0 disabled:cursor-default"
              />
              <span
                className={`relative grid min-h-[92px] content-center gap-1 rounded-spot border-2 py-4 pr-5 pl-[76px] text-print peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-paper max-[720px]:min-h-[68px] max-[720px]:py-3 max-[720px]:pr-2.5 max-[720px]:pl-[52px] ${
                  chosen ? "border-print bg-paper/6" : "border-print-soft"
                }`}
              >
                <span
                  ref={chosen ? spotRef : undefined}
                  aria-hidden="true"
                  className={`absolute top-1/2 left-5 -translate-y-1/2 max-[720px]:left-3 ${
                    chosen
                      ? "table-chip"
                      : "size-(--chip-size) rounded-full border-2 border-dashed border-print-faint"
                  }`}
                />
                <b className="text-[24px] leading-tight font-extrabold max-[720px]:text-body">
                  {side === "under" ? t("table.under") : t("table.over")}
                </b>
                <small className="text-body text-print-soft tabular-nums max-[720px]:text-note">
                  {t("table.range", { from: a, to: b })}
                </small>
              </span>
            </label>
          );
        })}
      </fieldset>
    </Felt>
  );
}
