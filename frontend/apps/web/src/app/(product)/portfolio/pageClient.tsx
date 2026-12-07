"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { HEADING, OUTLINE_ON_CARBON, SECTION_GRID } from "../../../components/page-styles";
import { getExplorerAddressUrl } from "../../../app-shell/chain-registry";
import { FOCUS_ON_PAPER, LINK, MAIN_BUTTON } from "../../../features/casino/table-room/styles";
import { isOpenBet, type BetLine } from "../../../features/portfolio/bet-line";
import { BetStubs } from "../../../features/portfolio/bet-list";
import { ClaimSummary } from "../../../features/portfolio/claim-slip";
import { PortfolioHead, useChainName } from "../../../features/portfolio/portfolio-head";
import { useClaims } from "../../../features/portfolio/useClaims";
import { useHoldings, type Holding } from "../../../features/portfolio/useHoldings";
import { usePlayerBetLines } from "../../../features/portfolio/usePlayerBetLines";
import { PrintedFigure } from "../../../features/receipt/printed-figure";
import { shortId, splitAmount } from "../../../features/receipt/receipt";
import { useRelease } from "../../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../../ssot/sdk";

/** Bets read for the stakes still open, and the newest of them printed as stubs. */
const READ = 100;
const STUBS = 6;

/** The player's own overview: what waits to be claimed, where the money is, and the newest bets. */
export function PortfolioPageClient() {
  const t = useTranslations("portfolio.overview");
  const { release } = useRelease();
  const { sdk } = useSSOTSDK();
  const claims = useClaims();
  const bets = usePlayerBetLines(READ);
  const account = sdk?.account;
  if (!release || !account)
    return (
      <div className="bg-carbon font-text text-body text-paper">
        <PortfolioHead
          title={t("title")}
          lede={t("noRelease")}
          connect={release ? t("connect") : undefined}
        />
      </div>
    );
  return (
    <div className="bg-paper font-text text-body text-carbon">
      <PortfolioHead
        title={t("title")}
        lede={t("lede", { wallet: shortId(account) })}
        paper={
          <ClaimSummary
            claims={claims}
            footer={
              <Link href="/portfolio/claims" className={MAIN_BUTTON}>
                {t("claims.open")}
              </Link>
            }
          />
        }
      >
        <WalletLinks account={account} />
      </PortfolioHead>
      <Money lines={bets.lines} betsKnown={!bets.loading && !bets.failed} />
      <Recent {...bets} />
    </div>
  );
}

function WalletLinks({ account }: { account: string }) {
  const t = useTranslations("app.walletMenu");
  const { chainId } = useRelease();
  const [copied, setCopied] = React.useState(false);
  const href = getExplorerAddressUrl(chainId, account);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(account);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => void copy()} className={OUTLINE_ON_CARBON}>
        <span role="status">{t(copied ? "copied" : "copyAddress")}</span>
      </button>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer noopener" className={OUTLINE_ON_CARBON}>
          {t("viewOnExplorer")}
        </a>
      ) : null}
    </div>
  );
}

/** Where the wallet's money is, one row of three figures for each asset. */
function Money({ lines, betsKnown }: { lines: readonly BetLine[]; betsKnown: boolean }) {
  const t = useTranslations("portfolio.overview.money");
  const errors = useTranslations("app.txErrors");
  const chain = useChainName();
  const { data, error, isLoading } = useHoldings();
  const holdings = error ? [] : (data ?? []);
  return (
    <section aria-labelledby="portfolio-money-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="portfolio-money-title" className={HEADING}>
            {t("title")}
          </h2>
          <p
            role={error ? "alert" : isLoading ? "status" : undefined}
            className="mt-4 max-w-[34em] text-lede text-faded"
          >
            {error
              ? errors("readFailed")
              : isLoading
                ? t("loading", { chain })
                : t("lede", { chain })}
          </p>
        </div>
        <div className="grid gap-y-10 lg:col-span-12">
          {holdings.map((holding) => (
            <HoldingFigures
              key={holding.asset}
              holding={holding}
              open={
                betsKnown
                  ? lines.filter((line) => line.asset === holding.asset && isOpenBet(line))
                  : undefined
              }
            />
          ))}
        </div>
        <p className="mt-8 lg:col-span-12">
          <Link href="/liquidity" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
            {t("manage")}
          </Link>
        </p>
      </div>
    </section>
  );
}

function HoldingFigures({ holding, open }: { holding: Holding; open?: readonly BetLine[] }) {
  const t = useTranslations("portfolio.overview.money");
  const { symbol, decimals } = holding;
  const atStake = open?.every((line) => line.stake != null)
    ? open.reduce((sum, line) => sum + line.stake!, 0n)
    : undefined;
  const figures = [
    { key: "wallet", value: holding.wallet, detail: t("wallet.detail") },
    {
      key: "pool",
      value: holding.deposited,
      detail:
        holding.deposited == null
          ? t("pool.incomplete")
          : t("pool.detail", { count: Number(holding.deposits) })
    },
    {
      key: "bets",
      value: atStake,
      detail: open ? t("bets.detail", { count: open.length }) : t("bets.unknown")
    }
  ] as const;
  return (
    <dl className="grid grid-cols-1 gap-x-columns gap-y-8 md:grid-cols-3">
      {figures.map((figure) => (
        <div key={figure.key} className="border-t border-thermal pt-6">
          <dt className="font-semibold">{t(`${figure.key}.title`)}</dt>
          <dd className="mt-2 text-price text-ink">
            {figure.value == null ? (
              "—"
            ) : (
              <>
                <PrintedFigure
                  value={{
                    ...splitAmount(figure.value, decimals, Math.min(2, decimals)),
                    sign: ""
                  }}
                />{" "}
                <small className="ml-1 text-note font-semibold">{symbol}</small>
              </>
            )}
          </dd>
          <dd className="mt-3 max-w-[30em] text-faded">{figure.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

function Recent({
  lines,
  loading,
  failed
}: {
  lines: readonly BetLine[];
  loading: boolean;
  failed: boolean;
}) {
  const t = useTranslations("portfolio.overview.recent");
  const bets = useTranslations("portfolio.bets");
  return (
    <section aria-labelledby="portfolio-recent-title" className="bg-paper pb-section text-carbon">
      <div className={SECTION_GRID}>
        <h2 id="portfolio-recent-title" className={`mb-head lg:col-span-8 ${HEADING}`}>
          {t("title")}
        </h2>
        <div className="lg:col-span-12">
          {failed ? (
            <p role="alert" className="mb-6 max-w-[46em] border-l-2 border-ink pl-4">
              {bets("failed")}
            </p>
          ) : null}
          {lines.length > 0 ? (
            <>
              <BetStubs lines={lines.slice(0, STUBS)} />
              <p className="mt-8">
                <Link href="/portfolio/activity" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
                  {t("all")}
                </Link>
              </p>
            </>
          ) : loading ? (
            <p role="status" className="text-faded">
              {bets("loading")}
            </p>
          ) : failed ? null : (
            <p>
              {bets("empty")}{" "}
              <Link href="/casino" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
                {bets("play")}
              </Link>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
