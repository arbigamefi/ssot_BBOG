"use client";

import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { HEADING, SECTION_GRID } from "../../../components/styles";
import { TicketStub } from "../../../components/ticket-stub";
import { describeOutcome } from "../../receipt/outcome";
import { receiptFromRow } from "../../receipt/receipt";
import { readCasinoOutcome } from "../room/outcome";
import type { Room } from "../room/use-game-room";

/** How many settled bets a room lists. */
const STUB_COUNT = 4;

/** Sentences run on as the script sets them: Chinese puts no space after its full stop. */
const sentences = (list: readonly string[]) => list.join(list[0]?.endsWith("。") ? "" : " ");

/**
 * The game's latest settled bets as ticket stubs, wins and losses alike. Each stub opens its public
 * receipt; what it was on and what came up is read from the game once and kept.
 */
export function RoomReceipts({
  room,
  testnet,
  chainName
}: {
  room: Room;
  testnet: boolean;
  chainName: string;
}) {
  const t = useTranslations("casino.table.receipts");
  const tRoot = useTranslations();
  const locale = useLocale();
  const titleId = React.useId();
  const { chainId, decimals, gameHub, recentBets, recentBetsStatus } = room;
  const gameSlug = room.meta.slug;
  const stubs = React.useMemo(() => {
    const printed = [];
    for (const row of recentBets) {
      const receipt = receiptFromRow(row, { chainId, decimals });
      if (receipt) printed.push({ row, receipt });
      if (printed.length === STUB_COUNT) break;
    }
    return printed;
  }, [chainId, decimals, recentBets]);
  const outcomes = useQueries({
    queries: stubs.map(({ row }) => ({
      queryKey: ["casino", "outcome", gameSlug, chainId, row.gameHub, row.betId],
      enabled: Boolean(gameHub),
      staleTime: Infinity,
      retry: 1,
      queryFn: async () => {
        const bet = await gameHub!.getBet(BigInt(row.betId));
        return readCasinoOutcome({ gameHub, bet, gameSlug });
      }
    }))
  });
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

  return (
    <section aria-labelledby={titleId} className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-7">
          <h2 id={titleId} className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">
            {testnet ? t("ledeTestnet", { chain: chainName }) : t("lede")}
          </p>
        </div>
        {stubs.length === 0 ? (
          <p role="status" className="text-faded lg:col-span-8">
            {t(
              recentBetsStatus === "pending"
                ? "loading"
                : recentBetsStatus === "error"
                  ? "error"
                  : "empty"
            )}
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-columns lg:col-span-12 lg:grid-cols-2">
            {stubs.map(({ row, receipt }, index) => {
              const outcome = outcomes[index]?.data;
              return (
                <li key={receipt.betId}>
                  <TicketStub
                    href={receipt.href}
                    title={t("bet", { id: receipt.betId })}
                    detail={
                      <>
                        {outcome ? (
                          <span className="block">
                            {sentences(describeOutcome(outcome, tRoot, locale))}
                          </span>
                        ) : null}
                        {row.placedAt ? date.format(new Date(row.placedAt)) : null}
                      </>
                    }
                    label={t("net")}
                    value={receipt.net}
                    figure="amount"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
