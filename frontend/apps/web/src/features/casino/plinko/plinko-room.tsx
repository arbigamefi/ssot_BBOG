"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { plinko } from "./plinko-game";
import { usePlinkoSlip } from "./plinko-slip";
import { PlinkoTable } from "./plinko-table";

/** The plinko room: the pin board, the cups' pays and the risk on the felt. */
export function PlinkoRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.plinko");
  const room = useGameRoom(plinko, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={usePlinkoSlip(room)}
      rules={{ play: t("rules.play"), pays: t("rules.pays", { rate: frame.houseEdgeRate }) }}
      table={
        <PlinkoTable
          risk={room.bet}
          onRiskChange={room.setBet}
          outcome={outcomeOf("plinko", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
