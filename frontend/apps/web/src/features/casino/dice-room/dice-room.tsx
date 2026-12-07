"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";

import { getExplorerAddressUrl } from "../../../app-shell/chain-registry";
import { casinoVrfFeeBudget, formatNativeFee } from "../room/casino-round";
import type { GameRoom } from "../room/use-game-room";
import { formatQuote, quoteRaw } from "../table-room/slip-model";
import { TableRoom, useTableRoom } from "../table-room/table-room";
import { diceMultiplier } from "./dice-model";
import { useDiceSlipGame } from "./dice-slip-game";
import { DiceTable } from "./dice-table";

// The receipts and the rules sit below the room, so they load after it.
const DiceReceipts = dynamic(() => import("./dice-sections").then((mod) => mod.DiceReceipts));
const DiceRules = dynamic(() => import("./dice-sections").then((mod) => mod.DiceRules));

/** The dice room: the scale and its line on the felt, then the latest receipts and the rules. */
export function DiceRoom({ room }: { room: GameRoom }) {
  const t = useTranslations("casino.dice");
  const { chainId, release, game, casinoRound } = room;
  const frame = useTableRoom(room, "dice");
  const { access, chainName, houseEdgeBps, houseEdgeRate } = frame;
  const slipGame = useDiceSlipGame(room);

  const refundSeconds = release?.refundTimeoutSeconds;
  const fee = casinoVrfFeeBudget(casinoRound.vrfQuote);
  const figures = {
    houseEdgeRate,
    paysAtHalf:
      houseEdgeBps == null
        ? "—"
        : (({ whole, fraction }) => `${whole}.${fraction}`)(diceMultiplier(50, houseEdgeBps)),
    minStake: room.poolSnapshot
      ? formatQuote(
          quoteRaw(room.poolSnapshot.minBetAmount, room.assetDecimals, "up"),
          room.assetDecimals
        )
      : "—",
    maxRounds: casinoRound.maxBetCount ? String(casinoRound.maxBetCount) : "—",
    feeBudget: fee == null ? "—" : formatNativeFee(fee, "ETH", "up"),
    refundWait: refundSeconds
      ? refundSeconds % 3600 === 0
        ? t("rules.hours", { count: refundSeconds / 3600 })
        : t("rules.minutes", { count: Math.ceil(refundSeconds / 60) })
      : "—",
    contractHref: (game && getExplorerAddressUrl(chainId, game.module)) || undefined
  };

  return (
    <TableRoom
      room={room}
      frame={frame}
      slipGame={slipGame}
      title={t("head.title")}
      lede={t("head.lede")}
      table={
        <DiceTable
          direction={room.diceDirection}
          line={room.diceTarget}
          onDirectionChange={room.changeDiceDirection}
          onLineChange={room.changeDiceTarget}
          {...frame.tableProps}
        />
      }
    >
      <DiceReceipts
        room={room}
        rows={room.recentBets}
        status={room.recentBetsStatus}
        testnet={access === "testnet"}
        chainName={chainName}
      />
      <DiceRules figures={figures} symbol={room.assetSymbol} />
    </TableRoom>
  );
}
