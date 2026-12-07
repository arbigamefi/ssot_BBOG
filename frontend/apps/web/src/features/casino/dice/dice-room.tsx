"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import { useGameRoom } from "../room/use-game-room";
import type { RoomSetup } from "../room/use-room-setup";
import { TableRoom, useTableFrame } from "../table/table-room";
import { dice } from "./dice-game";
import { withinBounds } from "./dice-rules";
import { useDiceSlip } from "./dice-slip";
import { DiceTable } from "./dice-table";

// The receipts and the rules sit below the room, so they load after it.
const DiceReceipts = dynamic(() => import("./dice-sections").then((mod) => mod.DiceReceipts));
const DiceRules = dynamic(() => import("./dice-sections").then((mod) => mod.DiceRules));

/** The dice room: the scale and its line on the felt, then the latest receipts and the rules. */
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
      title={t("head.title")}
      lede={t("head.lede")}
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
    >
      <DiceReceipts room={room} testnet={frame.access === "testnet"} chainName={frame.chainName} />
      <DiceRules room={room} houseEdgeRate={frame.houseEdgeRate} />
    </TableRoom>
  );
}
