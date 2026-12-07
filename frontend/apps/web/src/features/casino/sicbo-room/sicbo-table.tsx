"use client";

import * as React from "react";

import { figureOf, figureText } from "../../receipt/receipt";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { createRollMotion, type RollMotion } from "./roll-motion";
import { useSicBoCopy, type Roll } from "./sicbo-copy";
import { DieCube, MiniDie } from "./sicbo-die";
import {
  areaChance,
  areaKey,
  areaMultiplier,
  diceTotal,
  factorOf,
  ROWS,
  sameArea,
  type Area,
  type Dice,
  type SicBoOutcome
} from "./sicbo-model";

const areaOf = (outcome: SicBoOutcome): Area => ({
  kind: outcome.betKind,
  value: outcome.betValue
});
const diceOf = (outcome: SicBoOutcome) => outcome.rolls.map((roll) => roll.dice);

/**
 * The sic bo table: a dark dish under a glass dome at the top left, what you bet on beside it,
 * and the layout printed on the felt below, as at a real table. The dome is shaken until the random
 * number arrives, then the dice settle on the faces it chose and the dome lifts (roll-motion.ts).
 * Every area the dice make true lights; a net win is paid on your chip.
 */
export function SicBoTable({
  area,
  onAreaChange,
  ...props
}: {
  area: Area;
  onAreaChange: (area: Area) => void;
} & TableProps<SicBoOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked, outcome } = props;
  const copy = useSicBoCopy();
  const { t } = copy;
  const layoutId = React.useId();
  const historyId = React.useId();
  const stageRef = React.useRef<HTMLDivElement>(null);
  const bowlRef = React.useRef<HTMLDivElement>(null);
  const domeRef = React.useRef<HTMLDivElement>(null);
  const dieRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const shadowRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  /** The dice whose true areas light, and whether your area won the bet. */
  const [hit, setHit] = React.useState<{ dice: Dice; won: boolean } | null>(null);
  const [history, record] = useHistory<Roll>(8);

  const table = useTable<SicBoOutcome, RollMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: stageRef,
    create: ({ reduced, current, landed, done }) =>
      createRollMotion({
        reduced,
        events: {
          onRattle: () => sound.engine.current?.rattle(),
          onSettle: () => sound.engine.current?.settle(),
          onShake: (i) => {
            setHit(null);
            landed(i - 1);
          },
          onRoll: (i) => {
            const roll = current()?.rolls[i];
            if (!roll) return;
            setHit({ dice: roll.dice, won: false });
            record([roll]);
          },
          onDone: done
        }
      }),
    draw: (motion) => {
      motion.dice.forEach((die, k) => {
        const el = dieRefs.current[k];
        const shadow = shadowRefs.current[k];
        if (!el || !shadow) return;
        // Lengths are in die widths, and a percentage translate is one of the die's own widths.
        el.style.transform = `translate(${(die.x * 100).toFixed(2)}%, ${(die.y * 100).toFixed(2)}%) scale(${(1 + die.lift * 0.22).toFixed(3)}) rotateZ(${die.rz.toFixed(1)}deg) rotateX(${die.rx.toFixed(1)}deg) rotateY(${die.ry.toFixed(1)}deg)`;
        shadow.style.transform = `translate(${((die.x + 0.075 + die.lift * 0.2) * 100).toFixed(2)}%, ${((die.y + 0.125 + die.lift * 0.25) * 100).toFixed(2)}%) scale(${(0.95 - die.lift * 0.15).toFixed(3)})`;
        shadow.style.opacity = (0.85 - die.lift * 0.35).toFixed(3);
      });
      const { x, y, rot } = motion.bowl;
      if (bowlRef.current)
        bowlRef.current.style.transform =
          x || y || rot
            ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`
            : "";
      domeRef.current?.toggleAttribute("data-open", motion.open);
    },
    clear: () => setHit(null),
    show: (bet) => {
      if (!sameArea(areaOf(bet), area)) onAreaChange(areaOf(bet));
    },
    play: (motion, bet) => motion.play(diceOf(bet)),
    place: (motion, bet) => {
      motion.place(diceOf(bet));
      record(bet.rolls);
    },
    // The last roll lights every area it makes true; your chip turns red only when your area won
    // that roll and the bet as a whole won.
    settle: (bet, win) => {
      const last = bet.rolls.at(-1)!;
      setHit({ dice: last.dice, won: Boolean(win) && last.won });
    }
  });

  // Changing the area after a result clears the layout for the next bet; the dice stay as they lay.
  const choose = (next: Area) => {
    if (sameArea(next, area)) return;
    if (table.done || hit) table.clear();
    onAreaChange(next);
  };

  const status: React.ReactNode = table.waiting ? (
    t("table.status.waiting")
  ) : table.done && outcome ? (
    copy.rolledPrint(outcome.rolls, areaOf(outcome))
  ) : hit ? (
    <>
      {copy.dicePrint(hit.dice)}
      {t("table.total", { total: diceTotal(hit.dice) })}
    </>
  ) : table.round ? (
    t("table.roll", table.round)
  ) : table.playing ? (
    t("table.status.falling")
  ) : locked ? (
    ""
  ) : (
    t("table.status.ready")
  );

  const pays = (target: Area, dice = 1) =>
    houseEdgeBps != null ? areaMultiplier(target, houseEdgeBps, dice) : null;
  const paysText = (target: Area, dice = 1) => {
    const value = pays(target, dice);
    return value ? figureText(value) : "–";
  };
  const yourPays = pays(area);
  const figure = "gap-2 @max-[460px]/felt:gap-0.5";
  const size = "text-[26px] whitespace-nowrap @max-[460px]/felt:text-[20px]";

  const areaLabel = (target: Area) =>
    target.kind === "singleFace"
      ? t("table.singleLabel", {
          area: copy.area(target),
          m: paysText(target),
          chance: areaChance(target)
        })
      : t("table.areaLabel", {
          area: copy.area(target),
          m: paysText(target),
          chance: areaChance(target)
        });

  const cell = (target: Area) => {
    const chosen = sameArea(target, area);
    const lit = hit != null && factorOf(target, hit.dice) > 0;
    const { kind, value } = target;
    return (
      <button
        key={areaKey(target)}
        type="button"
        className="table-area"
        aria-pressed={chosen}
        aria-label={areaLabel(target)}
        disabled={locked}
        data-kind={kind}
        data-value={value}
        data-hit={lit || undefined}
        data-won={(!table.hushed && chosen && lit && hit?.won) || undefined}
        onClick={() => choose(target)}
      >
        {kind === "small" || kind === "big" || kind === "anyTriple" ? (
          <>
            <span data-name>{copy.area(target)}</span>
            <span data-sub>{t(`table.range.${kind}`)}</span>
          </>
        ) : kind === "specificDouble" || kind === "specificTriple" ? (
          <span data-dd>
            {Array.from({ length: kind === "specificDouble" ? 2 : 3 }, (_, k) => (
              <MiniDie key={k} n={value} />
            ))}
          </span>
        ) : kind === "total" ? (
          <span data-tn>{value}</span>
        ) : (
          <MiniDie n={value} />
        )}
        <span data-p>{paysText(target)}×</span>
        <span data-chip aria-hidden="true">
          {chosen ? <span ref={paidRef} data-pay /> : null}
        </span>
      </button>
    );
  };

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-6 pb-4 max-[720px]:px-3 max-[720px]:pt-[18px]"
      hush="inset-0 [--hush-at:138px_130px] [--hush-size:200px_190px] @max-[460px]/felt:[--hush-at:86px_92px] @max-[460px]/felt:[--hush-size:140px_130px]"
      rule={t("table.rule", {
        one: paysText({ kind: "singleFace", value: 1 }, 1),
        two: paysText({ kind: "singleFace", value: 1 }, 2),
        three: paysText({ kind: "singleFace", value: 1 }, 3),
        rate: houseEdgeRate
      })}
      paidRef={paidRef}
      chips="[--chip-size:26px] @max-[460px]/felt:[--chip-size:20px]"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-[26px] gap-y-3.5 @max-[460px]/felt:gap-x-3.5 @max-[460px]/felt:gap-y-2.5">
        <div ref={stageRef} aria-hidden="true" className="table-dish z-7">
          <div ref={bowlRef} data-c="bowl">
            <div data-c="dish" />
            <div data-c="dice">
              {[0, 1, 2].map((k) => (
                <React.Fragment key={k}>
                  <span
                    ref={(el) => {
                      shadowRefs.current[k] = el;
                    }}
                    data-c="shadow"
                  />
                  <DieCube
                    ref={(el) => {
                      dieRefs.current[k] = el;
                    }}
                  />
                </React.Fragment>
              ))}
            </div>
            <div ref={domeRef} data-c="dome" data-open="" />
          </div>
        </div>

        <div className="grid min-w-0 gap-2.5 @max-[460px]/felt:gap-2">
          <div className="flex flex-wrap gap-x-[22px] gap-y-2 @max-[460px]/felt:grid @max-[460px]/felt:gap-1">
            <Figure label={t("table.yourBet")} className={figure}>
              <span className="text-[22px] leading-[1.15] font-extrabold text-print @max-[460px]/felt:text-[17px]">
                {copy.area(area)}
              </span>
            </Figure>
            <Figure
              label={t("table.chance")}
              value={figureOf(areaChance(area))}
              suffix="%"
              size={size}
              className={figure}
            />
            <Figure
              label={t("table.pays")}
              value={yourPays}
              suffix="×"
              size={size}
              className={figure}
            >
              {yourPays && area.kind === "singleFace" ? (
                <span className={`font-print leading-none font-extrabold text-print ${size}`}>
                  {t("table.eachDie", { m: figureText(yourPays) })}
                </span>
              ) : null}
            </Figure>
          </div>
          <NetWin
            table={table}
            className="text-[32px] @max-[620px]/felt:text-[28px] @max-[460px]/felt:hidden"
          />
          <p
            aria-hidden="true"
            className="min-h-[2.8em] max-w-[24em] text-note leading-normal text-print-soft @max-[460px]/felt:hidden"
          >
            {status}
          </p>
          <div className="flex min-w-0 items-center gap-2.5 @max-[460px]/felt:flex-wrap @max-[460px]/felt:gap-1.5">
            <SoundButton
              sound={sound}
              compact="w-8 flex-none justify-center px-0! [&_[data-label]]:sr-only @max-[460px]/felt:size-[30px]"
            />
            <div className="min-w-0">
              <p id={historyId} className="sr-only">
                {t("table.history")}
              </p>
              <ol aria-labelledby={historyId} className="table-dice-history">
                {history.length === 0 ? (
                  <li data-none>{t("table.noHistory")}</li>
                ) : (
                  history.map((item) => (
                    <li key={item.id} data-paid={item.won || undefined}>
                      <span className="sr-only">
                        {t(item.won ? "table.tilePaid" : "table.tile", {
                          dice: copy.diceText(item.dice)
                        })}
                      </span>
                      {item.dice.map((n, k) => (
                        <MiniDie key={k} n={n} />
                      ))}
                    </li>
                  ))
                )}
              </ol>
            </div>
          </div>
        </div>
      </div>

      <div role="group" aria-labelledby={layoutId} className="table-layout">
        <span id={layoutId} className="sr-only">
          {t("table.layout")}
        </span>
        {ROWS.map((row) => (
          <div key={row.id} data-row={row.id}>
            {row.areas.map(cell)}
          </div>
        ))}
      </div>
    </Felt>
  );
}
