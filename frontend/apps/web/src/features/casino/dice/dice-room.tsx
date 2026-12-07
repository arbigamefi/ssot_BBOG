"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { joined } from "../../../lib/amount";
import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { dice } from "./dice-game";
import { diceMultiplier, withinBounds } from "./dice-rules";
import { useDiceSlip } from "./dice-slip";
import { DiceTable } from "./dice-table";

/** The dice room: the scale and its line on the felt. */
export function DiceRoom({ setup }: { setup: RoomSetup }) {
  const t = useTranslations("casino.dice");
  const room = useGameRoom(dice, setup);
  const frame = useTableFrame(room);
  const { bet, setBet } = room;
  return (
    <TableRoom
      room={room}
      frame={frame}
      slip={useDiceSlip(room)}
      rules={{
        play: t("rules.play"),
        pays: t("rules.pays", {
          rate: frame.houseEdgeRate,
          pays: room.houseEdgeBps == null ? "—" : joined(diceMultiplier(50, room.houseEdgeBps))
        })
      }}
      table={
        <DiceTable
          direction={bet.direction}
          line={bet.line}
          onDirectionChange={(direction) => setBet(withinBounds({ ...bet, direction }))}
          onLineChange={(line) => setBet(withinBounds({ ...bet, line }))}
          outcome={outcomeOf("dice", room.outcome)}
          {...frame.tableProps}
        />
      }
    />
  );
}
