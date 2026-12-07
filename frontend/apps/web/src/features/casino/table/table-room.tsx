"use client";

import * as React from "react";
import { useLocale } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../../config/casino-access";
import { getAppChain } from "../../../config/chain-registry";
import { useGameName } from "../use-game-name";
import type { Room } from "../room/use-game-room";
import { GameClosedState } from "./game-closed";
import { Printer, usePrinter } from "./printer";
import { RoomSlip } from "./room-slip";
import { SiteStrip } from "../../../components/site-strip";
import type { SlipGame } from "./slip-parts";
import { TableSwitch } from "./table-switch";

/** What every room's table, slip and printer share. */
export function useTableFrame(room: Room) {
  const locale = useLocale();
  const access = getCasinoAccess(room.chainId);
  const { houseEdgeBps } = room;
  const rate = (bps: number | undefined) =>
    bps == null
      ? "—"
      : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
          bps / 10_000
        );
  const houseEdgeRate = rate(houseEdgeBps);
  const printer = usePrinter(room);
  return {
    access,
    chainName: getAppChain(room.chainId)?.name ?? String(room.chainId),
    houseEdgeRate,
    /** What comes back on average, 98% at a 2% edge. */
    returnRate: rate(houseEdgeBps == null ? undefined : 10_000 - houseEdgeBps),
    printer,
    tableProps: {
      houseEdgeBps,
      houseEdgeRate,
      locked: room.busy || isBettingClosed(access),
      phase: room.phase,
      revealing: printer.revealing,
      hushed: printer.hushed,
      decimals: room.decimals,
      symbol: room.symbol,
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
  slip,
  title,
  lede,
  table,
  children
}: {
  room: Room;
  frame: Pick<
    ReturnType<typeof useTableFrame>,
    "access" | "chainName" | "houseEdgeRate" | "printer"
  >;
  slip: SlipGame;
  title: string;
  lede: string;
  /** The game's felt. */
  table: React.ReactNode;
  /** What the room prints below the table. */
  children?: React.ReactNode;
}) {
  const { access, chainName, houseEdgeRate, printer } = frame;
  const gameName = useGameName();
  if (room.closed) return <GameClosedState gameName={gameName(room.meta) ?? room.meta.label} />;
  return (
    <div
      data-hushed={printer.hushed || undefined}
      className="house-floor bg-carbon font-text text-body text-paper"
    >
      <SiteStrip access={access} chainName={chainName} symbol={room.symbol} />
      <TableSwitch current={room.meta.slug} />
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
          placedAt={room.openBet?.placedAt}
          className="house-lights relative z-2 col-start-2 row-start-1 -mb-1.5 self-end max-[1080px]:col-start-1 max-[1080px]:row-start-auto max-[1080px]:mt-2 max-[1080px]:-mb-[30px] max-[1080px]:w-full max-[1080px]:max-w-[560px] max-[720px]:hidden"
        />
        <RoomSlip
          game={slip}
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
