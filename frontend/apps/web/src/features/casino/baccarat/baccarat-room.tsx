"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { baccarat } from "./baccarat-game";
import { useBaccaratSlip } from "./baccarat-slip";
import { BaccaratTable } from "./baccarat-table";

/** The baccarat room: the shoe, the two hands and the three spots for your bet on the felt. */
export function BaccaratRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.baccarat");
  const room = useGameRoom(baccarat, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useBaccaratSlip(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <BaccaratTable
          side={room.bet}
          onSideChange={room.setBet}
          outcome={outcomeOf("baccarat", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
