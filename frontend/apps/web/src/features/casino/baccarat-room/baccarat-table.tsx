"use client";

import * as React from "react";

import { figureOf, figureText } from "../../receipt/receipt";
import type { BaccaratSide } from "../room/params";
import { Felt, Figure, NetWin } from "../table-room/felt";
import { SoundButton, useTableSound } from "../table-room/table-controls";
import { useHistory, useTable, type TableProps } from "../table-room/use-table";
import { useBaccaratCopy } from "./baccarat-copy";
import {
  HANDS,
  sideChance,
  sideMultiplier,
  SPOTS,
  suitOf,
  suitsOf,
  type BaccaratHand,
  type BaccaratOutcome,
  type HandSide,
  type Suit
} from "./baccarat-model";
import { createDealMotion, type DealMotion, type DealNote, type DealView } from "./deal-motion";
import { PlayingCard } from "./playing-card";

/** The bead road: six beads a column, the last twelve columns. */
const ROAD_ROWS = 6;
const ROAD_COLS = 12;

const EMPTY_VIEW: DealView = {
  cards: { player: [], banker: [] },
  totals: { player: null, banker: null },
  note: null,
  winner: null
};

/** The order of a hand's card spots on the felt: the third card lies outside the first two. */
const SLOT_ORDER: Record<HandSide, readonly number[]> = { player: [2, 0, 1], banker: [0, 1, 2] };

/**
 * The baccarat table, seen from above with the dealer's side at the top: the shoe at the top right,
 * the Player and Banker hands with their card spots printed on the felt, and the three spots for
 * your bet under them. Four cards go out face down when the bet is placed and stay down until the
 * random number arrives; then they turn over in dealing order, a third card is drawn when the rule
 * says so, and the winning hand lights (deal-motion.ts). A net win is paid beside your chip.
 */
export function BaccaratTable({
  side,
  onSideChange,
  ...props
}: {
  side: BaccaratSide;
  onSideChange: (side: BaccaratSide) => void;
} & TableProps<BaccaratOutcome>) {
  const { houseEdgeBps, houseEdgeRate, locked, outcome } = props;
  const copy = useBaccaratCopy();
  const { t } = copy;
  const betsId = React.useId();
  const roadId = React.useId();
  const betsRef = React.useRef<HTMLDivElement>(null);
  const shoeRef = React.useRef<HTMLDivElement>(null);
  const paidRef = React.useRef<HTMLSpanElement>(null);
  const sound = useTableSound();

  const [view, setView] = React.useState<DealView>(EMPTY_VIEW);
  /** The hands of the bet on the felt, for their suits. */
  const [hands, setHands] = React.useState<readonly BaccaratHand[]>([]);
  /** How many of them are marked. */
  const [marked, setMarked] = React.useState(0);
  const [up, setUp] = React.useState<{ side: BaccaratSide; won: boolean } | null>(null);
  const [history, record] = useHistory<{ side: BaccaratSide }>(ROAD_ROWS * 60);

  const table = useTable<BaccaratOutcome, DealMotion>(props, {
    rounds: (bet) => bet.rolls.length,
    inView: betsRef,
    create: ({ reduced, current, done }) =>
      createDealMotion({
        reduced,
        events: {
          onChange: setView,
          onSlide: () => sound.engine.current?.slide(),
          onTurn: () => sound.engine.current?.snap(),
          onHand: (i) => {
            const hand = current()?.rolls[i];
            if (!hand) return;
            setMarked(i + 1);
            setUp({ side: hand.outcome, won: false });
            record([{ side: hand.outcome }]);
          },
          onDone: done
        }
      }),
    // The cards stay until they are swept.
    clear: () => {
      setUp(null);
      setMarked(0);
    },
    wait: () => setHands([]),
    show: (bet) => {
      setHands(bet.rolls);
      if (bet.side !== side) onSideChange(bet.side);
    },
    play: (motion, bet) => motion.play(bet.rolls),
    place: (motion, bet) => {
      motion.place(bet.rolls);
      setMarked(bet.rolls.length);
      record(bet.rolls.map((hand) => ({ side: hand.outcome })));
    },
    // The winner lights its spot; your chip turns red only when it won and the bet as a whole won.
    settle: (bet, win) => {
      const last = bet.rolls.at(-1)!;
      setUp({ side: last.outcome, won: Boolean(win) && last.won });
    }
  });

  // Changing the bet after a result clears the spots for the next bet; the cards stay as they lie.
  const choose = (next: BaccaratSide) => {
    if (next === side) return;
    if (table.done) table.clear();
    onSideChange(next);
  };

  const noteText = (note: DealNote) => {
    if (note.kind === "hand") return t("table.status.hand", { k: note.k, n: note.n });
    if (note.kind === "draws")
      return t("table.status.draws", { side: t(`table.hand.${note.side}`) });
    if (note.player >= 8 && note.banker >= 8)
      return t("table.status.naturals", { player: note.player, banker: note.banker });
    const natural: HandSide = note.player >= 8 ? "player" : "banker";
    return t("table.status.natural", {
      side: t(`table.hand.${natural}`),
      total: note[natural]
    });
  };
  const shown = marked > 0 ? hands[marked - 1] : undefined;
  const status: React.ReactNode = table.waiting
    ? t("table.status.waiting")
    : table.done && outcome
      ? copy.cameText(outcome.rolls, outcome.side)
      : view.winner && shown
        ? copy.result(shown)
        : view.note
          ? noteText(view.note)
          : table.playing
            ? table.round
              ? t("table.status.hand", table.round)
              : t("table.status.turning")
            : locked
              ? ""
              : t("table.status.ready");

  // A card's suit, from the hand it was dealt for (its key is bet.hand.spot); a blank has none.
  const suitOfCard = (key: string, hand: HandSide, k: number): Suit => {
    const dealtFor = hands[Number(key.split(".")[1] ?? 0)];
    return dealtFor ? suitOf(suitsOf(dealtFor), hand, k) : 0;
  };

  const multiples = Object.fromEntries(
    SPOTS.map((spot) => [spot, houseEdgeBps != null ? sideMultiplier(spot, houseEdgeBps) : null])
  ) as Record<BaccaratSide, ReturnType<typeof sideMultiplier> | null>;
  const size = "text-[30px] @max-[460px]/felt:text-[24px]";

  const road = [...history].reverse();
  const start = Math.max(0, (Math.ceil(road.length / ROAD_ROWS) - ROAD_COLS) * ROAD_ROWS);
  const beads = road.slice(start);

  return (
    <Felt
      table={table}
      sound={sound}
      title={t("table.title")}
      className="px-8 pt-[26px] pb-4 max-[720px]:px-3 max-[720px]:pt-[18px]"
      hush="inset-0 [--hush-at:50%_38%] [--hush-size:54%_36%] @max-[460px]/felt:[--hush-size:80%_36%]"
      rule={t("table.rule", { rate: houseEdgeRate })}
      paidRef={paidRef}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-wrap gap-x-7 gap-y-2 @max-[460px]/felt:gap-x-5 @max-[460px]/felt:gap-y-1">
          <Figure
            label={t("table.chance")}
            value={figureOf(sideChance(side))}
            suffix="%"
            size={size}
          />
          <Figure label={t("table.pays")} value={multiples[side]} suffix="×" size={size} />
        </div>
        <div ref={shoeRef} aria-hidden="true" className="table-shoe">
          <span />
        </div>
      </div>

      <div
        aria-hidden="true"
        className="table-hands relative z-7"
        data-tie={view.winner === "tie" || undefined}
      >
        {HANDS.map((hand) => {
          const cards = view.cards[hand];
          const total = view.totals[hand];
          return (
            <div
              key={hand}
              className="table-hand"
              data-side={hand}
              data-win={view.winner === hand || undefined}
              data-lose={
                (view.winner != null && view.winner !== hand && view.winner !== "tie") || undefined
              }
            >
              <p data-c="head">
                <span data-c="name">{t(`table.hand.${hand}`)}</span>
                <span data-c="total" data-on={total != null || undefined}>
                  {total ?? "–"}
                </span>
              </p>
              <div data-c="cards">
                {SLOT_ORDER[hand].map((k) => {
                  const card = cards[k];
                  return (
                    <span key={k} data-c="slot" data-k={k} data-filled={card ? "" : undefined}>
                      {card ? (
                        <PlayingCard
                          key={card.key}
                          rank={card.rank}
                          suit={suitOfCard(card.key, hand, k)}
                          up={card.up}
                          gone={card.gone}
                          delay={card.delay}
                          shoe={shoeRef}
                        />
                      ) : null}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div
        ref={betsRef}
        role="group"
        aria-labelledby={betsId}
        className="mt-4 grid grid-cols-[1fr_0.82fr_1fr] gap-3 @max-[460px]/felt:mt-3 @max-[460px]/felt:gap-2"
      >
        <span id={betsId} className="sr-only">
          {t("table.bets")}
        </span>
        {SPOTS.map((spot) => {
          const chosen = spot === side;
          const isUp = up?.side === spot;
          const pays = multiples[spot];
          const m = pays ? figureText(pays) : "–";
          return (
            <button
              key={spot}
              type="button"
              className="table-bet"
              aria-pressed={chosen}
              aria-label={t("table.spotLabel", {
                side: copy.side(spot),
                m,
                chance: sideChance(spot)
              })}
              disabled={locked}
              data-up={isUp || undefined}
              data-won={(!table.hushed && isUp && up?.won) || undefined}
              onClick={() => choose(spot)}
            >
              <span data-name>{copy.side(spot)}</span>
              <span data-sub>{t("table.spot", { m })}</span>
              <span data-chip aria-hidden="true">
                {chosen ? <span ref={paidRef} data-pay /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-5 gap-y-3 @max-[460px]/felt:mt-3 @max-[460px]/felt:grid-cols-1">
        <div className="grid min-w-0 gap-2 @max-[460px]/felt:hidden">
          <NetWin table={table} className="text-[34px] @max-[620px]/felt:text-[28px]" />
          <p
            aria-hidden="true"
            className="min-h-[1.45em] max-w-[24em] text-note leading-normal text-print-soft"
          >
            {status}
          </p>
        </div>
        <div className="flex items-end gap-3 @max-[460px]/felt:items-center @max-[460px]/felt:justify-between">
          <SoundButton
            sound={sound}
            compact="w-8 flex-none justify-center px-0! [&_[data-label]]:sr-only @max-[460px]/felt:size-[30px]"
          />
          <div>
            <p id={roadId} className="sr-only">
              {t("table.history")}
            </p>
            <ol aria-labelledby={roadId} className="table-road">
              {Array.from({ length: ROAD_ROWS * ROAD_COLS }, (_, k) => {
                const bead = beads[k];
                if (!bead) return <li key={`e${k}`} aria-hidden="true" data-side="none" />;
                return (
                  <li
                    key={bead.id}
                    data-side={bead.side}
                    data-new={start + k === road.length - 1 || undefined}
                  >
                    <span aria-hidden="true">{t(`table.bead.${bead.side}`)}</span>
                    <span className="sr-only">{copy.side(bead.side)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </Felt>
  );
}
