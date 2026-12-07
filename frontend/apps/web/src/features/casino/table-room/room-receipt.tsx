"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { PrintedFigure } from "../../receipt/printed-figure";
import { PrintedReceipt } from "../../receipt/printed-receipt";
import { joined, receiptFromResult } from "../../receipt/receipt";
import type { CasinoTerminalRoundResult } from "../room/resolution";
import type { GameRoom } from "../room/use-game-room";
import { SheetHead, type SlipSheet } from "./sheet-head";
import { LINE_BUTTON, LINK, MAIN_BUTTON, SHEET_FULL, SHEET_PHONE } from "./styles";

type Tearing = "again" | "change" | null;

/** The receipt's lines about the game in the room. */
export type ReceiptGame = {
  /** The bet in one line: "Dice, win on 1–50". */
  line: string;
  /** The numbers it covers, when the line does not say. */
  covers?: string;
  /**
   * What came up, as words for the summary line and screen readers, and as print. `detail` prints
   * under it on the full receipt only: baccarat's last hand, card by card.
   */
  rolled: { text: string; print?: React.ReactNode; detail?: React.ReactNode } | null;
};

/**
 * The settled slip, printed out of the slot once the ball has stopped: the rolls, the stamp and
 * the exact amounts, torn along its lower edge. "Bet again" and "Change bet" tear it away; the
 * receipt stays on its public page. A closed phone sheet shows the roll, the net result and the
 * two actions.
 */
export function RoomReceipt({
  game,
  room,
  result,
  chainName,
  houseEdgeRate,
  onAnnounce,
  sheet
}: {
  game: ReceiptGame;
  room: GameRoom;
  result: CasinoTerminalRoundResult;
  chainName: string;
  houseEdgeRate: string;
  /** Says the result once, in the room's live region. */
  onAnnounce: (text: string) => void;
  sheet: SlipSheet;
}) {
  const t = useTranslations("casino.table.receipt");
  const tReceipt = useTranslations("receipt");
  const [tearing, setTearing] = React.useState<Tearing>(null);
  const { assetSymbol: symbol, assetDecimals: decimals, chainId } = room;
  const receipt = receiptFromResult(result, room.casinoOutcome, {
    chainId,
    decimals,
    gameHub: room.release?.contracts.gameHub
  });
  const rolled = game.rolled?.text ?? null;
  const net = `${receipt.net.sign}${joined(receipt.net)}`;
  const announcement = t("announce", { rolled: rolled ?? "", net, symbol });
  React.useEffect(() => onAnnounce(announcement), [announcement, onAnnounce]);

  const finish = (how: Exclude<Tearing, null>) => {
    if (how === "again") room.handleResultPlayAgain();
    else room.handleResultClose();
  };
  const tear = (how: Exclude<Tearing, null>) => {
    if (tearing) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true) {
      finish(how);
      return;
    }
    setTearing(how);
  };

  return (
    <PrintedReceipt
      receipt={receipt}
      symbol={symbol}
      houseEdgeRate={houseEdgeRate}
      head={
        <SheetHead sheet={sheet} title={rolled ?? game.line} display={game.rolled?.print}>
          <PrintedFigure value={receipt.net} className="text-[22px] leading-none" />
        </SheetHead>
      }
      title={game.line}
      details={
        <>
          {game.covers ? <p className="mt-1 text-note text-faded">{game.covers}</p> : null}
          {rolled ? (
            <p className="mt-1 font-semibold break-keep">{game.rolled?.print ?? rolled}</p>
          ) : null}
          {game.rolled?.detail}
          <p className="text-note text-faded">{chainName}</p>
        </>
      }
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget || event.animationName !== "tear" || !tearing)
          return;
        finish(tearing);
      }}
      className={`rounded-t-sheet px-6 pt-7 pb-10 ${SHEET_PHONE} ${
        tearing
          ? "motion-safe:animate-tear"
          : "motion-safe:animate-print [--print-delay:0s] [--print-time:1.4s] max-[720px]:animate-none"
      }`}
      contentClassName={SHEET_FULL}
      stampClassName="top-16 right-4 size-[84px] max-[720px]:top-[118px] max-[720px]:size-[76px] max-[720px]:[animation-delay:0.15s]"
      links={
        <p className="mt-4 text-note">
          <Link href={receipt.href} className={LINK}>
            {tReceipt("open")}
          </Link>
        </p>
      }
      footer={
        <div className="mt-5 grid grid-cols-2 gap-2 max-[720px]:group-data-closed/sheet:mt-2">
          <button type="button" onClick={() => tear("again")} className={MAIN_BUTTON}>
            <b className="font-semibold">{t("again")}</b>
          </button>
          <button
            type="button"
            onClick={() => tear("change")}
            className={`${LINE_BUTTON} min-h-14 rounded-sheet text-body`}
          >
            {t("change")}
          </button>
        </div>
      }
    />
  );
}
