"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { toUnixMs } from "../room/round-phase";
import type { Room } from "../room/use-game-room";
import { useNow } from "./printer";
import { SheetHead, type SlipSheet } from "./sheet-head";
import { formatQuote } from "./slip-model";
import { GameLine, QuoteLine, SlipHeader, type SlipGame } from "./slip-parts";
import { DIVIDER, LINK, MAIN_BUTTON } from "../../../components/styles";
import { SHEET, SHEET_FULL } from "./styles";

/** Placed and waiting: the paper is printing, so its edge is still plain. */
export function PrintingSlip({
  game,
  room,
  sheet
}: {
  game: SlipGame;
  room: Room;
  sheet: SlipSheet;
}) {
  const t = useTranslations("casino.table");
  const tReceipt = useTranslations("receipt");
  const locale = useLocale();
  const { decimals, openBet, phase, symbol } = room;
  const now = useNow(phase === "waiting");
  const amount = (raw: bigint) => formatQuote(raw, decimals);
  const perRound = openBet?.amountPerRoll ?? room.perRound;
  const rounds = openBet?.betCount ?? room.rounds;
  const stake = openBet?.stake ?? perRound * BigInt(rounds);
  const houseEdgeBps = openBet?.houseEdgeBps ?? room.houseEdgeBps;
  const placedMs = toUnixMs(openBet?.placedAt);
  const seconds = placedMs ? Math.max(0, Math.floor((now - placedMs) / 1000)) : 0;
  const deadline = openBet?.refundDeadline
    ? new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "UTC"
      }).format(new Date(openBet.refundDeadline * 1000))
    : "—";
  const lost = room.placing.status === "mined";

  const { title, note } = (() => {
    if (lost)
      return {
        title: t("notice.error.unconfirmed.lead"),
        note: t("notice.error.unconfirmed.body")
      };
    switch (phase) {
      case "placing":
      case "revealing":
      case "settleOffered":
      case "failed":
        return { title: t(`print.${phase}.title`), note: t(`print.${phase}.note`) };
      case "waiting":
        return { title: t("print.waiting.title"), note: t("print.waiting.note", { seconds }) };
      case "slow":
        return { title: t("print.slow.title"), note: t("print.slow.note", { time: deadline }) };
      case "refundable":
        return {
          title: t("print.refundable.title"),
          note: t("print.refundable.note", { amount: amount(stake), symbol })
        };
      default:
        return { title: t("print.settling.title"), note: t("print.settling.note") };
    }
  })();
  const action = (() => {
    if (lost)
      return room.checkingTransaction
        ? { label: t("action.checking") }
        : { label: t("action.checkTransaction"), run: room.checkTransaction };
    if (room.settle) return { label: t("print.settleOffered.button"), run: room.settle };
    if (room.refund)
      return {
        label: t("print.refundable.button", { amount: amount(stake), symbol }),
        run: room.refund
      };
  })();
  const feeding = !lost && phase !== "refundable" && phase !== "failed";
  const betId = room.openBetId;

  return (
    <article
      aria-label={t("slip.label")}
      aria-busy="true"
      className={`${SHEET} motion-safe:animate-print [--print-delay:0s] [--print-time:0.5s] max-[720px]:animate-none`}
    >
      <SheetHead sheet={sheet} title={title}>
        {phase === "waiting" ? (
          <span className="text-note whitespace-nowrap text-faded tabular-nums">
            {t("print.seconds", { seconds })}
          </span>
        ) : null}
      </SheetHead>
      <div className={SHEET_FULL}>
        <SlipHeader
          right={betId != null ? tReceipt("bet", { id: betId.toString() }) : t("slip.title")}
        />
        <GameLine game={game} />
        <hr className={DIVIDER} />
      </div>
      <div role="status" className={SHEET_FULL}>
        <p className="text-lede font-semibold max-[720px]:hidden">{title}</p>
        {feeding ? (
          <div aria-hidden="true" className="print-feed my-3 h-3 motion-safe:animate-feed" />
        ) : null}
        <p className={`text-note text-faded ${feeding ? "" : "mt-2"}`}>{note}</p>
      </div>
      <div className={SHEET_FULL}>
        <hr className={DIVIDER} />
        <ul>
          <QuoteLine label={tReceipt("lines.stake")} value={`${amount(stake)} ${symbol}`} />
          <QuoteLine
            label={game.lines?.[0]?.label ?? (rounds > 1 ? t("slip.eachWin") : t("slip.ifWin"))}
            value={
              houseEdgeBps == null
                ? "—"
                : `${amount(game.payout(perRound, houseEdgeBps))} ${symbol}`
            }
          />
        </ul>
      </div>
      {action ? (
        <div className="mt-4">
          <button
            type="button"
            disabled={!action.run}
            onClick={() => void action.run?.()}
            className={`${MAIN_BUTTON} w-full`}
          >
            <b className="font-semibold">{action.label}</b>
          </button>
        </div>
      ) : null}
      {phase === "failed" ? (
        <p className="mt-4 text-note max-[720px]:mb-2">
          <Link
            href={betId != null ? `/portfolio/activity/${betId.toString()}` : "/portfolio/activity"}
            className={LINK}
          >
            {t("print.open")}
          </Link>
        </p>
      ) : null}
    </article>
  );
}
