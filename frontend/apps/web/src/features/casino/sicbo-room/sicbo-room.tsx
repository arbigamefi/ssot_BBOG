"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useSicBoSlipGame } from "./sicbo-slip-game";
import { SicBoTable } from "./sicbo-table";

/** The sic bo room: the dish under its glass dome on the felt, and the layout printed below it. */
export function SicBoRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.sicBo");
  const frame = useTableRoom(room, "sic-bo");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useSicBoSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <SicBoTable
          area={{ kind: room.sicBoKind, value: room.sicBoValue }}
          onAreaChange={({ kind, value }) => room.changeSicBo(kind, value)}
          {...frame.tableProps}
        />
      }
    />
  );
}
