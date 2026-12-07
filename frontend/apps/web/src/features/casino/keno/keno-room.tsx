"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { keno } from "./keno-game";
import { useKenoSlip } from "./keno-slip";
import { KenoTable } from "./keno-table";

/** The keno room: the blower, the board and the pay strip on the felt. */
export function KenoRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.keno");
  const room = useGameRoom(keno, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useKenoSlip(room)}
      rules={{ play: t("rules.play"), pays: t("rules.pays", { rate: frame.houseEdgeRate }) }}
      table={
        <KenoTable
          picks={room.bet}
          onPicksChange={room.setBet}
          outcome={outcomeOf("keno", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
