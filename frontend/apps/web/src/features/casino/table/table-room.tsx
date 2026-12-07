"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useLocale } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../../config/casino-access";
import { getAppChain } from "../../../config/chain-registry";
import { useGameName } from "../use-game-name";
import type { Room } from "../room/use-game-room";
import { GameClosedState } from "./game-closed";
import { Printer, usePrinter } from "./printer";
import { RoomBar } from "./room-bar";
import { RoomSlip } from "./room-slip";
import { RulesSlip, type GameRules } from "./rules-slip";
import { SiteStrip } from "../../../components/site-strip";
import type { SlipGame } from "./slip-parts";
import { SoundProvider } from "./sound";

// The receipts sit below the room, so they load after it.
const RoomReceipts = dynamic(() => import("./room-receipts").then((mod) => mod.RoomReceipts));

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
 * A game room in Carbon copy, in two layers: the table is the game, the paper is the proof. The
 * room's bar first; then the felt takes the width, and beside it the printer's slot with the slip
 * and the receipt hanging from it; the game's latest receipts below. On a phone the slip is a sheet
 * docked to the bottom. While a result is shown the lights go down on everything but the table.
 */
export function TableRoom({
  room,
  frame,
  slip,
  rules,
  table
}: {
  room: Room;
  frame: Pick<
    ReturnType<typeof useTableFrame>,
    "access" | "chainName" | "houseEdgeRate" | "printer"
  >;
  slip: SlipGame;
  rules: GameRules;
  /** The game's felt. */
  table: React.ReactNode;
}) {
  const { access, chainName, houseEdgeRate, printer } = frame;
  const gameName = useGameName()(room.meta) ?? room.meta.label;
  const [readingRules, setReadingRules] = React.useState(false);
  if (room.closed) return <GameClosedState gameName={gameName} />;
  return (
    <SoundProvider>
      <div
        data-hushed={printer.hushed || undefined}
        className="house-floor bg-carbon font-text text-body text-paper"
      >
        <SiteStrip access={access} chainName={chainName} symbol={room.symbol} />
        <h1 className="sr-only">{gameName}</h1>
        <RoomBar current={room.meta.slug} onRules={() => setReadingRules(true)} />
        <div className="mx-auto box-content grid max-w-page grid-cols-[minmax(0,1fr)_minmax(360px,400px)] grid-rows-[auto_1fr] gap-x-[clamp(24px,3vw,48px)] px-gutter pb-section max-[1080px]:grid-cols-1 max-[1080px]:gap-y-5 max-[1080px]:pt-3 max-[720px]:gap-y-3 max-[720px]:pt-1">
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
        <div className="house-lights">
          <RoomReceipts room={room} testnet={access === "testnet"} chainName={chainName} />
        </div>
      </div>
      {readingRules ? (
        <RulesSlip
          game={gameName}
          rules={rules}
          room={room}
          onClose={() => setReadingRules(false)}
        />
      ) : null}
    </SoundProvider>
  );
}
