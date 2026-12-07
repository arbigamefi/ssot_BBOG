"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import type { CasinoAccess } from "../../../app-shell/casino-access";
import type { Room } from "../room/use-game-room";
import { PrintingSlip } from "./printing-slip";
import { QuoteSlip } from "./quote-slip";
import { RoomReceipt } from "./room-receipt";
import type { SlipGame } from "./slip-parts";

/**
 * The bet slip is the quote. Once the bet is placed a waiting slip feeds out of the printer's
 * slot, the receipt prints when the ball stops, and "Bet again" or "Change bet" tears it off. The
 * main button keeps one place in every state. On a phone the slip is a sheet docked to the bottom
 * of the screen: closed, it shows one summary line and the action.
 */
export function RoomSlip({
  game,
  room,
  access,
  chainName,
  houseEdgeRate,
  holdReceipt,
  className
}: {
  game: SlipGame;
  room: Room;
  access: CasinoAccess;
  chainName: string;
  houseEdgeRate: string;
  /** The ball is still rolling to the result; the receipt prints once it stops. */
  holdReceipt: boolean;
  className: string;
}) {
  const t = useTranslations("casino.table");
  const { phase, placing } = room;
  const signing = placing.status === "checking" || placing.status === "signing";
  const result = holdReceipt ? null : room.result;
  const printing = !result && !signing && room.busy;
  const [receiptNews, setReceiptNews] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const sheet = { open, toggle: () => setOpen((current) => !current) };

  // One polite line per change a screen reader user cannot see.
  const announcement = result
    ? receiptNews
    : signing
      ? t("announce.signing")
      : printing && phase === "waiting"
        ? t("announce.placed")
        : printing && phase === "refundable"
          ? t("announce.refundable")
          : "";

  return (
    <div
      data-slip=""
      data-closed={open ? undefined : ""}
      className={`group/sheet overflow-clip px-2 [overflow-clip-margin:8px] max-[720px]:fixed max-[720px]:inset-x-0 max-[720px]:top-auto max-[720px]:bottom-0 max-[720px]:z-30 max-[720px]:max-h-[86vh] max-[720px]:overflow-auto max-[720px]:overscroll-contain max-[720px]:px-0 ${className}`}
    >
      {result ? (
        <RoomReceipt
          game={game.receipt}
          room={room}
          result={result}
          chainName={chainName}
          houseEdgeRate={houseEdgeRate}
          onAnnounce={setReceiptNews}
          sheet={sheet}
        />
      ) : printing ? (
        <PrintingSlip game={game} room={room} sheet={sheet} />
      ) : (
        <QuoteSlip game={game} room={room} access={access} chainName={chainName} sheet={sheet} />
      )}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
