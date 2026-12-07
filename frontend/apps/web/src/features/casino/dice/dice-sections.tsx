"use client";

import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { getExplorerAddressUrl } from "../../../config/chain-registry";
import { FOCUS_ON_PAPER, HEADING, LINK, SECTION_GRID } from "../../../components/styles";
import { formatList } from "../../receipt/outcome";
import { joined } from "../../../lib/amount";
import { receiptFromRow } from "../../receipt/receipt";
import { readCasinoOutcome } from "../room/outcome";
import { TicketStub } from "../../../components/ticket-stub";
import type { Room } from "../room/use-game-room";
import { formatFee } from "../room/use-game-terms";
import { formatQuote, quoteRaw } from "../table/slip-model";
import { diceMultiplier, diceWinRange } from "./dice-rules";

/** How many settled dice bets the room lists. */
const STUB_COUNT = 4;

function SectionHead({ id, title, lede }: { id: string; title: string; lede: string }) {
  return (
    <div className="mb-head lg:col-span-7">
      <h2 id={id} className={HEADING}>
        {title}
      </h2>
      <p className="mt-4 max-w-[34em] text-lede text-faded">{lede}</p>
    </div>
  );
}

/**
 * The latest settled dice bets as ticket stubs, wins and losses alike. Each stub opens its public
 * receipt; its line and rolls are read from the game once and kept.
 */
export function DiceReceipts({
  room,
  testnet,
  chainName
}: {
  room: Room;
  testnet: boolean;
  chainName: string;
}) {
  const t = useTranslations("casino.dice.receipts");
  const locale = useLocale();
  const { chainId, decimals, gameHub, recentBets, recentBetsStatus } = room;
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
      queryKey: ["casino", "dice", "outcome", chainId, row.gameHub, row.betId],
      enabled: Boolean(gameHub),
      staleTime: Infinity,
      retry: 1,
      queryFn: async () => {
        const bet = await gameHub!.getBet(BigInt(row.betId));
        const outcome = await readCasinoOutcome({ gameHub, bet, gameSlug: "dice" });
        return outcome?.kind === "dice" ? outcome : null;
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
    <section aria-labelledby="dice-receipts-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <SectionHead
          id="dice-receipts-title"
          title={t("title")}
          lede={testnet ? t("ledeTestnet", { chain: chainName }) : t("lede")}
        />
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
              const placed = row.placedAt ? date.format(new Date(row.placedAt)) : "";
              let desc = placed;
              if (outcome) {
                const [from, to] = diceWinRange(outcome.direction, outcome.target);
                const rolls = formatList(
                  locale,
                  outcome.rolls.map((roll) => roll.value)
                );
                desc = t("desc", { from, to, count: outcome.rolls.length, rolls, date: placed });
              }
              return (
                <li key={receipt.betId}>
                  <TicketStub
                    href={receipt.href}
                    title={t("bet", { id: receipt.betId })}
                    detail={desc}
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

/** What the dice contract does, line by line, with today's figures. */
export function DiceRules({ room, houseEdgeRate }: { room: Room; houseEdgeRate: string }) {
  const t = useTranslations("casino.dice.rules");
  const { chainId, decimals, houseEdgeBps, meta, minStake, symbol } = room;
  const rows = ["roll", "line", "payout", "limits", "fees", "refund"] as const;
  const contractHref = getExplorerAddressUrl(chainId, meta.module);
  const wait = room.release.refundTimeoutSeconds;
  const figures = {
    symbol,
    rate: houseEdgeRate,
    pays: houseEdgeBps == null ? "—" : joined(diceMultiplier(50, houseEdgeBps)),
    min: minStake == null ? "—" : formatQuote(quoteRaw(minStake, decimals, "up"), decimals),
    rounds: room.maxRounds,
    fee: formatFee(room.fee),
    wait: !wait
      ? "—"
      : wait % 3600 === 0
        ? t("hours", { count: wait / 3600 })
        : t("minutes", { count: Math.ceil(wait / 60) })
  };
  return (
    <section aria-labelledby="dice-rules-title" className="bg-paper pb-section text-carbon">
      <div className={SECTION_GRID}>
        <SectionHead id="dice-rules-title" title={t("title")} lede={t("lede")} />
        <ul className="border-b border-thermal lg:col-span-12">
          {rows.map((key) => (
            <li
              key={key}
              className="grid grid-cols-1 items-baseline gap-x-columns gap-y-1 border-t border-thermal py-6 lg:grid-cols-12"
            >
              <h3 className="text-lede font-semibold lg:col-span-4">{t(`${key}.title`)}</h3>
              <p className="text-faded lg:col-span-5">{t(`${key}.body`, figures)}</p>
              {key === "roll" && contractHref ? (
                <a
                  href={contractHref}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`text-ink lg:col-span-3 lg:justify-self-end ${LINK} ${FOCUS_ON_PAPER}`}
                >
                  {t("contract")}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
