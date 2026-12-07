"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useBaccaratSlipGame } from "./baccarat-slip-game";
import { BaccaratTable } from "./baccarat-table";

/** The baccarat room: the shoe, the two hands and the three spots for your bet on the felt. */
export function BaccaratRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.baccarat");
  const frame = useTableRoom(room, "baccarat");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useBaccaratSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <BaccaratTable
          side={room.baccaratSide}
          onSideChange={room.setBaccaratSide}
          {...frame.tableProps}
        />
      }
    />
  );
}
