"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { roulette } from "./roulette-game";
import { useRouletteSlip } from "./roulette-slip";
import { RouletteTable } from "./roulette-table";

/** The roulette room: the wheel and the layout on the felt. */
export function RouletteRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.roulette");
  const room = useGameRoom(roulette, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useRouletteSlip(room)}
      rules={{ play: t("rules.play"), pays: t("rules.pays", { rate: frame.houseEdgeRate }) }}
      table={
        <RouletteTable
          spots={room.bet}
          onSpotsChange={room.setBet}
          outcome={outcomeOf("roulette", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
