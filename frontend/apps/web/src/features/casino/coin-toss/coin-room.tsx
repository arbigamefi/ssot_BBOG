"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { coinToss } from "./coin-game";
import { useCoinSlip } from "./coin-slip";
import { CoinTable } from "./coin-table";

/** The coin toss room: the coin, its ring and the two spots for your call on the felt. */
export function CoinRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.coin");
  const room = useGameRoom(coinToss, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useCoinSlip(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <CoinTable
          side={room.bet}
          onSideChange={room.setBet}
          outcome={outcomeOf("coin-toss", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
