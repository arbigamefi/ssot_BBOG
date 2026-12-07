"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { sicBo } from "./sicbo-game";
import { useSicBoSlip } from "./sicbo-slip";
import { SicBoTable } from "./sicbo-table";

/** The sic bo room: the dish under its glass dome on the felt, and the layout printed below it. */
export function SicBoRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.sicBo");
  const room = useGameRoom(sicBo, setup);
  const frame = useTableFrame(room);
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useSicBoSlip(room)}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <SicBoTable
          area={room.bet}
          onAreaChange={room.setBet}
          outcome={outcomeOf("sic-bo", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
