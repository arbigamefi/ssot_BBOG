"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Address } from "@ssot/ssot/sdk";

import { getCasinoAccess } from "../../config/casino-access";
import { getAppChain } from "../../config/chain-registry";
import {
  FOCUS_ON_CARBON,
  OUTLINE_ON_CARBON,
  PAPER_BUTTON,
  SECTION_GRID
} from "../../components/styles";
import { useSSOTSDK } from "../../ssot/sdk";
import { useGameName } from "../casino/use-game-name";
import { buildShareUrl } from "../share/share-link";
import { describeOutcome } from "./outcome";
import { PrintedReceipt, type ReceiptProofRow } from "./printed-receipt";
import { exactAmount } from "../../lib/amount";
import { ReceiptClaim } from "./receipt-claim";
import { ReceiptDetails } from "./receipt-details";
import type { ReceiptPageBet, ReceiptPageView } from "./receipt-page-model";
import { buildReceiptPath } from "./receipt-path";
import { UnprintedReceipt } from "./unprinted-receipt";
import { useChainFacts } from "./use-chain-facts";

/** How often a page waiting on its bet asks the server again. */
const PENDING_REFRESH_MS = 10_000;

/** The public receipt of one bet, in Carbon copy: the printed receipt, then where its facts come from. */
export function ReceiptPage({ view }: { view: ReceiptPageView }) {
  const t = useTranslations("receipt.page");
  const { bet } = view;
  const access = getCasinoAccess(bet.chainId);
  const chainName = getAppChain(bet.chainId)?.name ?? String(bet.chainId);
  const game = useGameName()({ slug: bet.gameSlug, label: bet.gameLabel });

  return (
    <div className="bg-carbon font-text text-body text-paper">
      {access === "testnet" ? (
        <p className="border-b border-rule-carbon bg-carbon-deep py-2 text-note text-on-carbon-muted">
          <span className="mx-auto box-content block max-w-page px-gutter">
            {t("testnet", { chain: chainName })}
          </span>
        </p>
      ) : null}
      <div className={`${SECTION_GRID} gap-y-10 pt-4 pb-section`}>
        <div className="lg:col-span-5">
          <Link
            href={`/casino?chainId=${bet.chainId}`}
            className={`text-note text-on-carbon-muted hover:text-paper ${FOCUS_ON_CARBON}`}
          >
            {t("crumb")}
          </Link>
          <h1 className="mt-2 text-heading font-extrabold text-balance break-keep">
            {t(`title.${view.kind}`, { id: bet.betId })}
          </h1>
          <p className="mt-4 max-w-[34em] text-lede text-on-carbon-muted">
            {lede(view, t, game ?? t("aGame"), chainName)}
          </p>
          <Actions view={view} game={game} />
        </div>
        {view.kind === "printed" || view.kind === "pending" || view.kind === "indexing" ? (
          <div className="w-full max-w-[480px] lg:col-span-6 lg:col-start-7 lg:justify-self-end">
            <div aria-hidden="true" className="print-slot relative z-10 h-4" />
            <div className="-mt-2 mx-4 overflow-hidden pb-6">
              {view.kind === "printed" ? (
                <Printed view={view} game={game ?? "—"} chainName={chainName} />
              ) : (
                <UnprintedReceipt view={view} game={game ?? "—"} chainName={chainName} />
              )}
            </div>
          </div>
        ) : null}
      </div>
      {view.kind === "printed" ? <ReceiptDetails view={view} /> : null}
      {view.kind === "pending" || view.kind === "indexing" ? <RefreshWhileWaiting /> : null}
    </div>
  );
}

function lede(
  view: ReceiptPageView,
  t: ReturnType<typeof useTranslations>,
  game: string,
  chain: string
) {
  switch (view.kind) {
    case "printed":
      return t("lede.printed", { game, chain });
    case "pending":
      return t(`lede.${view.state}`, { game, chain });
    case "indexing":
      return t("lede.indexing", { chain });
    case "missing":
      return t("lede.missing", { chain });
    case "degraded":
      return t("lede.degraded");
  }
}

function Actions({ view, game }: { view: ReceiptPageView; game?: string }) {
  const t = useTranslations("receipt.page");
  const router = useRouter();
  const { bet } = view;
  const gameHref = `${bet.gameSlug ? `/casino/${bet.gameSlug}` : "/casino"}?chainId=${bet.chainId}`;
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      {view.kind === "degraded" ? (
        <button type="button" onClick={() => router.refresh()} className={PAPER_BUTTON}>
          {t("retry")}
        </button>
      ) : (
        <Link href={gameHref} className={PAPER_BUTTON}>
          {game && bet.gameSlug ? t("play", { game }) : t("casino")}
        </Link>
      )}
      {view.kind === "printed" ? <CopyLink bet={bet} /> : null}
      {view.kind === "pending" ? (
        <Link
          href={`/portfolio/activity/${bet.betId}?chainId=${bet.chainId}`}
          className={OUTLINE_ON_CARBON}
        >
          {t("activity")}
        </Link>
      ) : null}
    </div>
  );
}

function CopyLink({ bet }: { bet: ReceiptPageBet }) {
  const t = useTranslations("receipt.page");
  const { sdk } = useSSOTSDK();
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    const path = buildReceiptPath({ betId: bet.betId, chainId: bet.chainId, gameHub: bet.gameHub });
    const url = buildShareUrl({
      href: new URL(path, window.location.origin).toString(),
      referrer: sdk?.account
    });
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void copy()} className={OUTLINE_ON_CARBON}>
        {t("copy")}
      </button>
      <span role="status" className="text-note text-on-carbon-muted">
        {copied ? t("copied") : ""}
      </span>
    </>
  );
}

function Printed({
  view,
  game,
  chainName
}: {
  view: Extract<ReceiptPageView, { kind: "printed" }>;
  game: string;
  chainName: string;
}) {
  const t = useTranslations("receipt");
  const tRoot = useTranslations();
  const locale = useLocale();
  const { bet, receipt } = view;
  const chain = useChainFacts(bet);
  const outcome = chain.data?.outcome;
  const sentences = outcome ? describeOutcome(outcome, tRoot, locale) : [];
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
  const proof: ReceiptProofRow[] = view.payment
    ? [{ key: "payment", label: t("proof.payment"), value: t(`payment.${view.payment}`) }]
    : [];
  const claimable =
    view.poolId != null && view.player && (receipt.stamp === "voided" || receipt.owed) ? (
      <ReceiptClaim
        chainId={bet.chainId}
        poolId={view.poolId}
        player={view.player as Address}
        symbol={bet.symbol}
        decimals={bet.decimals}
      />
    ) : null;

  return (
    <PrintedReceipt
      receipt={receipt}
      symbol={bet.symbol}
      houseEdgeRate={view.houseEdgeBps == null ? "—" : percent.format(view.houseEdgeBps / 10_000)}
      title={game}
      details={
        <>
          {sentences.map((sentence) => (
            <p key={sentence} className="mt-1 font-semibold break-keep">
              {sentence}
            </p>
          ))}
          <p className="text-note text-faded">
            {view.placedBlock == null
              ? chainName
              : t("where", { chain: chainName, block: view.placedBlock.toLocaleString("en-US") })}
          </p>
        </>
      }
      fee={chain.data ? exactAmount(chain.data.fee, 18) : null}
      proof={proof}
      className="px-5 pt-6 pb-10 motion-safe:animate-print md:px-7 md:pt-8 md:pb-11"
    >
      {claimable}
    </PrintedReceipt>
  );
}

/** A bet still on its way: ask the server again until the receipt prints. */
function RefreshWhileWaiting() {
  const router = useRouter();
  React.useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), PENDING_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
