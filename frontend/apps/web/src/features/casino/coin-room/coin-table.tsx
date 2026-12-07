"use client";

import * as React from "react";

import { figureOf, figureText } from "../../receipt/receipt";
import type { CasinoOutcome } from "../room/outcome";
import type { CoinSide } from "../room/params";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { flipsOf, useCoinCopy, type Flip } from "./coin-copy";
import { CoinFace } from "./coin-face";
import { COIN_CHANCE, matchMultiplier, SIDES, sideKey } from "./coin-model";
import { createFlipMotion, type FlipMotion } from "./flip-motion";

type CoinOutcome = Extract<CasinoOutcome, { kind: "coin-toss" }>;

/** The coin's thickness in px, and the discs that make its reeded edge. */
const THICK = 12;
const LAYERS = 12;
const EDGE = Array.from({ length: LAYERS }, (_, k) => -THICK / 2 + ((k + 0.5) * THICK) / LAYERS);

const sidesOf = (outcome: CoinOutcome) => flipsOf(outcome).map((flip) => flip.tails);

/**
 * The coin toss table: the coin over a ring printed on the felt under the lamp, with the figures,
 * the status and the last results beside it, and the call as two spots printed below. The coin
 * spins in the air until the random number arrives, then comes down on the side the number chose,
 * flip after flip (flip-motion.ts). A net win is paid beside your chip.
 */
export function CoinTable({
  side,
  onSideChange,
  ...props
}: {
  side: CoinSide;
  onSideChange: (side: CoinSide) => void;
} & TableProps<CoinOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked, outcome, hushed } = props;
  const copy = useCoinCopy();
  const { t } = copy;
  const callId = React.useId();
  const historyId = React.useId();
  const callsRef = React.useRef<HTMLDivElement>(null);
  const coinRef = React.useRef<HTMLDivElement>(null);
  const shadowRef = React.useRef<HTMLDivElement>(null);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  const [up, setUp] = React.useState<{ tails: boolean; won: boolean } | null>(null);
  const [landed, setLanded] = React.useState<Flip[]>([]);
  const [history, record] = useHistory<Flip>(12);

  const table = useTable<CoinOutcome, FlipMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: callsRef,
    create: ({ reduced, current, landed, done }) =>
      createFlipMotion({
        reduced,
        events: {
          onToss: () => sound.engine.current?.flick(),
          onLand: (i) => {
            const bet = current();
            const flip = bet && flipsOf(bet)[i];
            if (!flip) return;
            setUp({ tails: flip.tails, won: false });
            setLanded((list) => [...list, flip]);
            record([flip]);
            sound.engine.current?.coin(flip.match);
            landed(i);
          },
          onDone: done
        }
      }),
    draw: (motion) => {
      const coin = coinRef.current;
      const shadow = shadowRef.current;
      if (!coin || !shadow) return;
      const lift = Math.max(0, motion.height);
      coin.style.transform = `translateY(${(-lift * 18).toFixed(2)}px) scale(${(1 + lift * 0.42).toFixed(4)}) rotateX(${motion.angle.toFixed(2)}deg) rotateY(${motion.wobble.toFixed(2)}deg)`;
      shadow.style.transform = `translate(${(lift * 22).toFixed(2)}px, ${(lift * 30).toFixed(2)}px) scale(${(1 - lift * 0.3).toFixed(4)})`;
      shadow.style.opacity = (0.95 - lift * 0.55).toFixed(3);
    },
    clear: () => {
      setUp(null);
      setLanded([]);
    },
    show: (bet) => {
      if (bet.chosen !== side) onSideChange(bet.chosen);
    },
    play: (motion, bet) => motion.play(sidesOf(bet)),
    place: (motion, bet) => {
      motion.place(sidesOf(bet));
      setLanded(flipsOf(bet));
      record(flipsOf(bet));
    },
    // The last side lights its spot; your chip turns red only when it matched and the bet as a
    // whole won.
    settle: (bet, win) => {
      const last = flipsOf(bet).at(-1)!;
      setUp({ tails: last.tails, won: Boolean(win) && last.match });
    }
  });

  // Changing the call after a result clears the spots for the next bet; the coin stays as it lay.
  const choose = (next: CoinSide) => {
    if (next === side) return;
    if (table.done || landed.length > 0) table.clear();
    onSideChange(next);
  };

  const status: React.ReactNode = table.waiting
    ? t("table.status.waiting")
    : table.round
      ? t("table.flip", table.round)
      : table.playing
        ? t("table.status.falling")
        : table.done && outcome && landed.length > 0
          ? copy.landedPrint(landed, outcome.chosen)
          : locked
            ? ""
            : t("table.status.ready");
  const multiple = houseEdgeBps != null ? matchMultiplier(houseEdgeBps) : null;
  const multipleText = multiple ? figureText(multiple) : "–";
  const size = "text-[30px] @max-[460px]/felt:text-[24px]";

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-7 pb-4 max-[720px]:px-3 max-[720px]:pt-[18px]"
      hush="inset-0 [--hush-at:29%_42%] [--hush-size:clamp(170px,30cqi,260px)_clamp(170px,30cqi,260px)] @max-[620px]/felt:[--hush-at:50%_42%]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={paidRef}
    >
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-x-[26px] gap-y-3.5 [grid-template-areas:'stage_head'_'stage_foot'] @max-[620px]/felt:grid-cols-1 @max-[620px]/felt:[grid-template-areas:'head'_'stage'_'foot']">
        <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 [grid-area:head] @max-[460px]/felt:gap-x-[22px] @max-[460px]/felt:gap-y-1">
          <Figure label={t("table.chance")} value={figureOf(COIN_CHANCE)} suffix="%" size={size} />
          <Figure label={t("table.pays")} value={multiple} suffix="×" size={size} />
        </div>

        <div aria-hidden="true" className="table-coin z-7 [grid-area:stage]">
          <div data-c="ring" />
          <div ref={shadowRef} data-c="shadow" />
          <div ref={coinRef} data-c="coin">
            <div data-c="face" style={{ transform: `translateZ(${THICK / 2}px)` }}>
              <CoinFace side="HEADS" />
            </div>
            {EDGE.map((z) => (
              <div key={z} data-c="edge" style={{ transform: `translateZ(${z.toFixed(2)}px)` }} />
            ))}
            <div data-c="face" style={{ transform: `rotateX(180deg) translateZ(${THICK / 2}px)` }}>
              <CoinFace side="TAILS" />
            </div>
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
                className="m-0 flex list-none flex-nowrap gap-[5px] overflow-hidden p-0"
              >
                {history.length === 0 ? (
                  <li className="text-note whitespace-nowrap text-print-soft">
                    {t("table.noHistory")}
                  </li>
                ) : (
                  history.map((item) => {
                    const up = item.tails ? "TAILS" : "HEADS";
                    return (
                      <li key={item.id} className="flex flex-none">
                        <span data-paid={item.match || undefined} className="table-minicoin">
                          <span className="sr-only">
                            {t(item.match ? "table.tileMatch" : "table.tile", {
                              face: copy.face(up)
                            })}
                          </span>
                          <CoinFace side={up} />
                        </span>
                      </li>
                    );
                  })
                )}
              </ol>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={callsRef}
        role="group"
        aria-labelledby={callId}
        className="mt-[18px] grid grid-cols-2 gap-3 @max-[460px]/felt:mt-3 @max-[460px]/felt:gap-2"
      >
        <span id={callId} className="sr-only">
          {t("table.call")}
        </span>
        {SIDES.map((face) => {
          const chosen = face === side;
          const isUp = up != null && up.tails === (face === "TAILS");
          return (
            <button
              key={face}
              type="button"
              className="table-call"
              aria-pressed={chosen}
              aria-label={t("table.spotLabel", { face: copy.face(face), m: multipleText })}
              disabled={locked}
              data-up={isUp || undefined}
              data-won={(!hushed && isUp && up?.won) || undefined}
              onClick={() => choose(face)}
            >
              <span data-mini>
                <CoinFace side={face} />
              </span>
              <span className="min-w-0">
                <span data-name>{t(`table.face.${sideKey(face)}`)}</span>
                <span data-sub>{t("table.spot", { m: multipleText })}</span>
              </span>
              <span data-chip aria-hidden="true">
                {chosen ? <span ref={paidRef} data-pay /> : null}
              </span>
            </button>
          );
        })}
      </div>
    </Felt>
  );
}
