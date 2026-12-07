"use client";

import * as React from "react";
import { useLocale } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../../app-shell/casino-access";
import { getAppChain } from "../../../app-shell/chain-registry";
import type { CasinoOutcome } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import { Printer, usePrinter } from "./printer";
import { RoomSlip, type SlipGame } from "./room-slip";
import { RoomStrip } from "./room-strip";
import { TableSwitch } from "./table-switch";

/**
 * What every table room works out from its game: the site state, the house edge, this game's
 * outcome once the table may show it, the printer, and the props every table takes.
 */
export function useTableRoom<K extends CasinoOutcome["kind"]>(room: GameRoom, kind: K) {
  const locale = useLocale();
  const access = getCasinoAccess(room.chainId);
  const houseEdgeBps = room.houseEdgeBps ?? room.release?.defaultHouseEdgeBps;
  const rate = (bps: number | undefined) =>
    bps == null
      ? "—"
      : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
          bps / 10_000
        );
  const houseEdgeRate = rate(houseEdgeBps);
  const outcome =
    room.casinoOutcome?.kind === kind && (room.stageReveal || room.showResult)
      ? (room.casinoOutcome as Extract<CasinoOutcome, { kind: K }>)
      : null;
  const printer = usePrinter(room, outcome);
  return {
    access,
    chainName: getAppChain(room.chainId)?.name ?? String(room.chainId),
    houseEdgeBps,
    houseEdgeRate,
    /** What comes back on average, 98% at a 2% edge. */
    returnRate: rate(houseEdgeBps == null ? undefined : 10_000 - houseEdgeBps),
    printer,
    tableProps: {
      houseEdgeBps,
      houseEdgeRate,
      locked: room.isBetPanelPending || isBettingClosed(access),
      phase: room.placeBetButtonPhase,
      outcome,
      revealing: printer.revealing,
      hushed: printer.hushed,
      decimals: room.assetDecimals,
      symbol: room.assetSymbol,
      onRolling: printer.onRolling,
      onLanded: printer.onLanded
    }
  };
}

/**
 * A game room in Carbon copy, in two layers: the table is the game, the paper is the proof. The way
 * to the other tables first; then the felt takes the width, and beside it the printer's slot with
 * the slip and the receipt hanging from it. On a phone the slip is a sheet docked to the bottom.
 * While a result is shown the lights go down on everything but the table.
 */
export function TableRoom({
  room,
  frame,
  slipGame,
  title,
  lede,
  table,
  children
}: {
  room: GameRoom;
  frame: Pick<
    ReturnType<typeof useTableRoom>,
    "access" | "chainName" | "houseEdgeRate" | "printer"
  >;
  slipGame: SlipGame;
  title: string;
  lede: string;
  /** The game's felt. */
  table: React.ReactNode;
  /** What the room prints below the table. */
  children?: React.ReactNode;
}) {
  const { access, chainName, houseEdgeRate, printer } = frame;
  return (
    <div
      data-hushed={printer.hushed || undefined}
      className="house-floor bg-carbon font-text text-body text-paper"
    >
      <RoomStrip access={access} chainName={chainName} symbol={room.assetSymbol} />
      <TableSwitch current={room.game?.slug} />
      <div className="mx-auto box-content grid max-w-page grid-cols-[minmax(0,1fr)_minmax(360px,400px)] grid-rows-[auto_1fr] gap-x-[clamp(24px,3vw,48px)] px-gutter pt-4 pb-section max-[1080px]:grid-cols-1 max-[1080px]:gap-y-5 max-[720px]:gap-y-3">
        <div className="house-lights col-start-1 row-start-1 pb-5 max-[1080px]:row-start-auto max-[1080px]:pb-0">
          <h1 className="text-heading font-extrabold">{title}</h1>
          <p className="mt-2 max-w-[60em] text-note text-pretty text-on-carbon-muted max-[720px]:hidden">
            {lede}
          </p>
        </div>
        <div className="col-start-1 row-start-2 self-start max-[1080px]:row-start-auto">
          {table}
        </div>
        <Printer
          state={printer.state}
          placedAt={room.casinoRound.activeBet?.placedAt}
          className="house-lights relative z-2 col-start-2 row-start-1 -mb-1.5 self-end max-[1080px]:col-start-1 max-[1080px]:row-start-auto max-[1080px]:mt-2 max-[1080px]:-mb-[30px] max-[1080px]:w-full max-[1080px]:max-w-[560px] max-[720px]:hidden"
        />
        <RoomSlip
          game={slipGame}
          room={room}
          access={access}
          chainName={chainName}
          houseEdgeRate={houseEdgeRate}
          holdReceipt={printer.rolling}
          className="house-lights col-start-2 row-start-2 self-start max-[1080px]:col-start-1 max-[1080px]:row-start-auto max-[1080px]:w-full max-[1080px]:max-w-[560px]"
        />
      </div>
      {children ? <div className="house-lights">{children}</div> : null}
    </div>
  );
}
