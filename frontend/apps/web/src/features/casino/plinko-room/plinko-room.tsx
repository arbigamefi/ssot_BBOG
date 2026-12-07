"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { usePlinkoSlipGame } from "./plinko-slip-game";
import { PlinkoTable } from "./plinko-table";

/** The plinko room: the pin board, the cups' pays and the risk on the felt. */
export function PlinkoRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.plinko");
  const frame = useTableRoom(room, "plinko");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={usePlinkoSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <PlinkoTable
          risk={room.plinkoRisk}
          onRiskChange={room.setPlinkoRisk}
          {...frame.tableProps}
        />
      }
    />
  );
}
