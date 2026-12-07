"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useSlotsSlipGame } from "./slots-slip-game";
import { SlotsTable } from "./slots-table";

/** The slots room: the machine set into the felt, with the pay table printed below. */
export function SlotsRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.slots");
  const frame = useTableRoom(room, "slots");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useSlotsSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={<SlotsTable returnRate={frame.returnRate} {...frame.tableProps} />}
    />
  );
}
