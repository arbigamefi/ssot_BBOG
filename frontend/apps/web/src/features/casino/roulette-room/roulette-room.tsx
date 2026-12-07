"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useRouletteSlipGame } from "./roulette-slip-game";
import { RouletteTable } from "./roulette-table";

/** The roulette room: the wheel and the layout on the felt. */
export function RouletteRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.roulette");
  const frame = useTableRoom(room, "roulette");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useRouletteSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <RouletteTable
          spots={room.rouletteSpots}
          onSpotsChange={room.setRouletteSpots}
          {...frame.tableProps}
        />
      }
    />
  );
}
