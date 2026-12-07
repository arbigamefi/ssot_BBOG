"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { GameRoom } from "../room/use-game-room";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { useCoinSlipGame } from "./coin-slip-game";
import { CoinTable } from "./coin-table";

/** The coin toss room: the coin, its ring and the two spots for your call on the felt. */
export function CoinRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.coin");
  const frame = useTableRoom(room, "coin-toss");
  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={useCoinSlipGame(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <CoinTable side={room.coinSide} onSideChange={room.setCoinSide} {...frame.tableProps} />
      }
    />
  );
}
