"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import type { DomainBet } from "@ssot/ssot";
import type { BetRow, GameHubEventRow } from "@ssot/ssot/indexer";

import { getExplorerAddressUrl, getExplorerTxUrl } from "../../../../../app-shell/chain-registry";
import {
  HEADING,
  OUTLINE_ON_CARBON,
  PAPER_BUTTON,
  SECTION_GRID
} from "../../../../../components/page-styles";
import { isTerminalBetState } from "../../../../../features/betting/bet-state";
import { isTerminalDomainBet } from "../../../../../features/casino/room/resolution";
import { DIVIDER, FOCUS_ON_PAPER, LINK } from "../../../../../features/casino/table-room/styles";
import { useGameName } from "../../../../../features/casino/use-game-name";
import { BetActions } from "../../../../../features/portfolio/bet-actions";
import {
  betResult,
  betSteps,
  matchesBetId,
  type BetStep
} from "../../../../../features/portfolio/bet-progress";
import { PortfolioHead, useChainName } from "../../../../../features/portfolio/portfolio-head";
import { exactAmount, shortId, splitAmount } from "../../../../../features/receipt/receipt";
import { buildReceiptPath } from "../../../../../features/receipt/receipt-path";
import { formatLocalDateTime } from "../../../../../i18n/format";
import { useRelease } from "../../../../../ssot/release/ReleaseProvider";
import { useSSOTRuntime } from "../../../../../ssot/runtime";
import { useSSOTSDK } from "../../../../../ssot/sdk";

function parseBetId(value: string) {
  return /^\d+$/.test(value) ? BigInt(value) : undefined;
}

/** The bet from the chain, and what this browser has indexed about it. */
function useBet(betId: string) {
  const { db } = useSSOTRuntime();
  const { sdk } = useSSOTSDK();
  const { chainId, release } = useRelease();
  const gameHub = release?.contracts.gameHub?.toLowerCase();
  const id = parseBetId(betId);
  const chain = useQuery({
    queryKey: ["ssot", "getBet", chainId, sdk?.release.contracts.gameHub, betId],
    enabled: Boolean(sdk && id !== undefined),
    queryFn: async (): Promise<DomainBet | null> => {
      try {
        return await sdk!.gameHub.getBet(id!);
      } catch {
        return null;
      }
    },
    // A finished bet never changes, so it is not asked for again.
    refetchInterval: (query) => (isTerminalDomainBet(query.state.data) ? false : 5_000)
  });
  const local = useQuery({
    queryKey: ["ssot", "bet", "local", chainId, gameHub, betId],
    enabled: Boolean(db && id !== undefined),
    queryFn: async () => {
      const [row, events] = await Promise.all([
        db!.bets.get(`${chainId}:${betId}`),
        db!.gameHubEvents.where("chainId").equals(chainId).toArray()
      ]);
      return {
        // Bet ids restart with every GameHub.
        row: row?.gameHub.toLowerCase() === gameHub ? (row ?? null) : null,
        events: events
          .filter((event) => event.gameHub.toLowerCase() === gameHub && matchesBetId(event, betId))
          .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex)
      };
    },
    refetchInterval: 2_000
  });
  return {
    bet: chain.data ?? null,
    row: local.data?.row ?? null,
    events: local.data?.events ?? [],
    loading: id !== undefined && (chain.isPending || local.isLoading),
    refetch: () => void chain.refetch()
  };
}

/** One bet for its player: where it stands, what can be done about it, and its proof on chain. */
export function BetDetailPageClient({ betId }: { betId: string }) {
  const t = useTranslations("portfolio.bet");
  const receipt = useTranslations("receipt");
  const chain = useChainName();
  const gameName = useGameName();
  const { chainId, release } = useRelease();
  const { bet, row, events, loading, refetch } = useBet(betId);
  const state = bet?.state ?? row?.state;
  const finished = isTerminalBetState(state);
  const gameId = (bet?.gameId ?? row?.gameId)?.toLowerCase();
  const game = release?.gamesMeta?.find((item) => item.gameId.toLowerCase() === gameId);
  const name = gameName(game);

  if (!state)
    return (
      <div className="bg-carbon font-text text-body text-paper">
        <PortfolioHead
          title={t(loading || !release ? "title" : "missing.title", { id: betId })}
          lede={
            !release
              ? t("noRelease")
              : loading
                ? t("loading", { chain })
                : t("missing.lede", { chain })
          }
        />
      </div>
    );

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <PortfolioHead
        title={t("title", { id: betId })}
        lede={t(`lede.${state}`, { game: name ?? receipt("page.aGame"), chain })}
        paper={
          <BetSheet
            betId={betId}
            game={name ?? "—"}
            bet={bet}
            row={row}
            events={events}
            state={state}
            onSent={refetch}
          />
        }
      >
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {finished ? (
            <Link
              href={buildReceiptPath({ betId, chainId, gameHub: release?.contracts.gameHub })}
              className={PAPER_BUTTON}
            >
              {t("receipt")}
            </Link>
          ) : null}
          {game && name ? (
            <Link href={`/casino/${game.slug}?chainId=${chainId}`} className={OUTLINE_ON_CARBON}>
              {receipt("page.play", { game: name })}
            </Link>
          ) : null}
        </div>
      </PortfolioHead>
      <section aria-labelledby="bet-steps-title" className="bg-paper py-section text-carbon">
        <div className={`${SECTION_GRID} gap-y-section`}>
          <div className="lg:col-span-5">
            <h2 id="bet-steps-title" className={`mb-head ${HEADING}`}>
              {t("steps.title")}
            </h2>
            <ol>
              {betSteps(state, bet, events).map((step, index) => (
                <Step key={step.key} step={step} index={index} />
              ))}
            </ol>
          </div>
          {bet ? <Facts bet={bet} /> : null}
        </div>
      </section>
    </div>
  );
}

/** The bet on paper: still printing while it is open, its result once it is finished. */
function BetSheet({
  betId,
  game,
  bet,
  row,
  events,
  state,
  onSent
}: {
  betId: string;
  game: string;
  bet: DomainBet | null;
  row: BetRow | null;
  events: readonly GameHubEventRow[];
  state: BetRow["state"];
  onSent: () => void;
}) {
  const t = useTranslations("portfolio.bet");
  const receipt = useTranslations("receipt");
  const chain = useChainName();
  const { release } = useRelease();
  const asset = release?.assets.find(
    (item) => item.address.toLowerCase() === (bet?.asset ?? row?.asset)?.toLowerCase()
  );
  const symbol = asset?.symbol ?? "";
  const decimals = asset?.decimals ?? 18;
  const finished = isTerminalBetState(state);
  const result = betResult(state, bet, row, events);
  const stake = bet?.stake ?? (row?.stake ? BigInt(row.stake) : undefined);
  const money = (value: bigint) => `${exactAmount(value, decimals)} ${symbol}`;
  const note = state === "voided" || state === "refunded" ? receipt(`notes.${state}`) : undefined;

  return (
    <article
      aria-label={receipt("bet", { id: betId })}
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{receipt("bet", { id: betId })}</span>
      </header>
      <p className="mt-4 text-lede font-semibold">{game}</p>
      <p className="text-note text-faded">{chain}</p>
      <hr className={DIVIDER} />
      <p role="status" className="font-semibold">
        {state === "placed" || state === "randomReady"
          ? receipt(`printing.${state}`)
          : t(`steps.${state}`)}
      </p>
      {finished ? null : (
        <div aria-hidden="true" className="print-feed mt-3 h-3 motion-safe:animate-feed" />
      )}
      <ul className="mt-4">
        {stake == null ? null : <SheetLine label={receipt("lines.stake")} value={money(stake)} />}
        {result ? (
          <>
            <SheetLine label={t("returned")} value={money(result.returned)} />
            <SheetLine
              label={receipt("net")}
              value={`${splitAmount(result.net, decimals, 0).sign}${money(result.net)}`}
            />
          </>
        ) : null}
      </ul>
      {note ? <p className="mt-2 text-note">{note}</p> : null}
      {bet ? <BetActions bet={bet} symbol={symbol} decimals={decimals} onSent={onSent} /> : null}
    </article>
  );
}

function SheetLine({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-baseline gap-2 py-1">
      <span>{label}</span>
      <span aria-hidden="true" className="print-leader" />
      <span className="text-right font-semibold whitespace-nowrap tabular-nums">{value}</span>
    </li>
  );
}

function Step({ step, index }: { step: BetStep; index: number }) {
  const t = useTranslations("portfolio.bet.steps");
  const locale = useLocale();
  const { chainId } = useRelease();
  const href = getExplorerTxUrl(chainId, step.txHash);
  return (
    <li className="flex gap-4 border-t border-thermal py-4 last:border-b">
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full border-2 leading-none font-extrabold ${
          step.done ? "border-ink text-ink" : "border-thermal text-faded"
        }`}
      >
        {index + 1}
      </span>
      <div className={step.done ? "" : "text-faded"}>
        <p className="font-semibold">{t(step.key)}</p>
        <p className="text-note text-faded">
          {step.done ? (step.at ? formatLocalDateTime(step.at, locale) : t("done")) : t("waiting")}
        </p>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className={`text-note text-ink ${LINK} ${FOCUS_ON_PAPER}`}
          >
            {t("view")}
          </a>
        ) : null}
      </div>
    </li>
  );
}

function Facts({ bet }: { bet: DomainBet }) {
  const t = useTranslations("portfolio.bet.facts");
  const receipt = useTranslations("receipt");
  const { release, chainId } = useRelease();
  const hub = release?.contracts.gameHub;
  const eth = (value: bigint) => receipt("proof.feeValue", { amount: exactAmount(value, 18) });
  const rows: Array<{ key: string; label: string; value: string; full?: string; href?: string }> = [
    ...(bet.requestId > 0n
      ? [
          {
            key: "request",
            label: receipt("proof.request"),
            value: shortId(bet.requestId.toString()),
            full: bet.requestId.toString()
          }
        ]
      : []),
    ...(/^0x0*$/.test(bet.randomHash)
      ? []
      : [
          {
            key: "hash",
            label: receipt("proof.hash"),
            value: shortId(bet.randomHash),
            full: bet.randomHash
          }
        ]),
    { key: "feePaid", label: t("feePaid"), value: eth(bet.vrfFeePaid) },
    { key: "fee", label: receipt("proof.fee"), value: eth(bet.vrfFeeCharged) },
    {
      key: "player",
      label: receipt("page.details.player"),
      value: shortId(bet.player),
      full: bet.player,
      href: getExplorerAddressUrl(chainId, bet.player) ?? undefined
    },
    ...(hub
      ? [
          {
            key: "gameHub",
            label: receipt("page.details.gameHub"),
            value: shortId(hub),
            full: hub,
            href: getExplorerAddressUrl(chainId, hub) ?? undefined
          }
        ]
      : [])
  ];
  return (
    <div className="lg:col-span-6 lg:col-start-7">
      <h2 className={`mb-head ${HEADING}`}>{t("title")}</h2>
      <dl className="border-b border-thermal">
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <dt className="text-faded">{row.label}</dt>
            <dd className="flex items-baseline gap-4 font-semibold tabular-nums">
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
                >
                  {row.value}
                </a>
              ) : (
                row.value
              )}
              {row.full ? <CopyValue label={row.label} value={row.full} /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const t = useTranslations("portfolio.bet.facts");
  const [state, setState] = React.useState<"copy" | "copied" | "failed">("copy");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <button
      type="button"
      aria-label={t("copyLabel", { label })}
      onClick={() => void copy()}
      className={`text-note text-ink ${LINK} ${FOCUS_ON_PAPER}`}
    >
      <span role="status">{t(state)}</span>
    </button>
  );
}
