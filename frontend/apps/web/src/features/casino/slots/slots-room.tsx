"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { slots } from "./slots-game";
import { useSlotsSlip } from "./slots-slip";
import { SlotsTable } from "./slots-table";

/** The slots room: the machine set into the felt, with the pay table printed below. */
export function SlotsRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.slots");
  const room = useGameRoom(slots, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useSlotsSlip(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <SlotsTable
          returnRate={frame.returnRate}
          outcome={outcomeOf("slots", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
