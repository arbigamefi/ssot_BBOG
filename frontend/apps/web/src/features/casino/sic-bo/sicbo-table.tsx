"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { figureOf, joined } from "../../../lib/amount";
import { Felt, Figure, LastResults } from "../table/felt";
import { useSound } from "../table/sound";
import { useHistory, useTable, type TableProps } from "../table/use-table";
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
} from "./sicbo-rules";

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
  const { houseEdgeBps, locked, outcome } = props;
  const copy = useSicBoCopy();
  const { t } = copy;
  const tt = useTranslations("casino.table");
  const layoutId = React.useId();
  const stageRef = React.useRef<HTMLDivElement>(null);
  const bowlRef = React.useRef<HTMLDivElement>(null);
  const domeRef = React.useRef<HTMLDivElement>(null);
  const dieRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const shadowRefs = React.useRef<Array<HTMLSpanElement | null>>([]);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useSound();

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
    return value ? joined(value) : "–";
  };
  const yourPays = pays(area);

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
      title={t("table.title")}
      className="[--stage:240px]"
      hush="inset-0 [--hush-at:50%_160px] [--hush-size:220px_190px] @max-[460px]/felt:[--hush-at:50%_146px] @max-[460px]/felt:[--hush-size:140px_130px]"
      figures={
        <>
          <Figure label={tt("chance")} value={figureOf(areaChance(area))} suffix="%" />
          <Figure label={tt("pays")} value={yourPays} suffix="×">
            {yourPays && area.kind === "singleFace"
              ? t("table.eachDie", { m: joined(yourPays) })
              : null}
          </Figure>
        </>
      }
      results={
        <LastResults className="table-dice-history">
          {history.map((item) => (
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
          ))}
        </LastResults>
      }
      stage={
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
      }
      status={status}
      paidRef={paidRef}
      chips="[--chip-size:26px] @max-[460px]/felt:[--chip-size:20px]"
    >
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
