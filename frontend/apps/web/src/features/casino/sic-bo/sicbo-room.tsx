"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { joined } from "../../../lib/amount";
import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { sicBo } from "./sicbo-game";
import { areaMultiplier } from "./sicbo-rules";
import { useSicBoSlip } from "./sicbo-slip";
import { SicBoTable } from "./sicbo-table";

/** The sic bo room: the dish under its glass dome on the felt, and the layout printed below it. */
export function SicBoRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.sicBo");
  const room = useGameRoom(sicBo, setup);
  const frame = useTableFrame(room);
  /** What a single face pays when `dice` of the three show it. */
  const single = (dice: number) =>
    room.houseEdgeBps == null
      ? "–"
      : joined(areaMultiplier({ kind: "singleFace", value: 1 }, room.houseEdgeBps, dice));
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useSicBoSlip(room)}
      rules={{
        play: t("rules.play"),
        pays: t("rules.pays", {
          one: single(1),
          two: single(2),
          three: single(3),
          rate: frame.houseEdgeRate
        })
      }}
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
