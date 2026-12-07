"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useKenoSlipGame } from "./keno-slip-game";
import { KenoTable } from "./keno-table";

/** The keno room: the blower, the board and the pay strip on the felt. */
export function KenoRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.keno");
  const frame = useTableRoom(room, "keno");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useKenoSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <KenoTable picks={room.kenoSpots} onPicksChange={room.setKenoSpots} {...frame.tableProps} />
      }
    />
  );
}
