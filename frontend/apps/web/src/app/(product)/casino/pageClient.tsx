"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../../config/casino-access";
import { getAppChain } from "../../../config/chain-registry";
import { FOCUS_ON_CARBON, SECTION_GRID } from "../../../components/styles";
import { TESTNET_USDC_FAUCET } from "../../../config/site";
import { getDefaultCasinoPoolAssetContext } from "../../../ssot/release/pool-asset";
import { LobbyTables } from "../../../features/casino/lobby-tables";
import { useCasinoStats } from "../../../features/casino/use-casino-stats";
import { BettingClosed, ClosedDock } from "../../../features/home/home-sections";
import { PrintedFigure } from "../../../components/printed-figure";
import { splitAmount, type SignedAmount } from "../../../lib/amount";
import { InviteStrip } from "../../../features/rewards/invite-strip";
import { useRelease } from "../../../ssot/release/release-provider";

/**
 * The casino lobby in Carbon copy, all on carbon. The tables are the page: one small felt table per
 * game the release ships and GameHub has not disabled, each with its win chance and what one bet
 * can return, under one line with the title and the site state. No paper: paper is for the slip and
 * the receipt in the rooms.
 */
export function CasinoLobbyClient() {
  const t = useTranslations("casino.lobby");
  const { chainId, release } = useRelease();
  const access = getCasinoAccess(chainId);
  const chainName = getAppChain(chainId)?.name ?? String(chainId);

  return (
    <div className="bg-carbon font-text text-body text-paper">
      <InviteStrip />
      <header>
        <div
          className={`${SECTION_GRID} items-end gap-y-5 pt-8 pb-7 md:pt-10 max-[560px]:pt-5 max-[560px]:pb-5`}
        >
          <h1
            id="casino-title"
            className="text-heading font-extrabold text-balance break-keep lg:col-span-5"
          >
            {t("title")}
          </h1>
          {!release ? (
            <p className="max-w-[34em] text-lede text-on-carbon-muted lg:col-span-12">
              {t("noRelease")}
            </p>
          ) : isBettingClosed(access) ? (
            <div className="lg:col-span-7 lg:justify-self-end">
              <BettingClosed access={access} />
            </div>
          ) : access === "testnet" ? (
            <p className="text-note text-on-carbon-muted lg:col-span-7 lg:justify-self-end lg:text-right">
              {t("testnet.note", { chain: chainName })}{" "}
              <a
                href={TESTNET_USDC_FAUCET}
                target="_blank"
                rel="noreferrer noopener"
                className={`font-semibold whitespace-nowrap text-paper underline decoration-1 underline-offset-4 ${FOCUS_ON_CARBON}`}
              >
                {t("testnet.faucet")}
              </a>
            </p>
          ) : null}
        </div>
      </header>
      {release ? (
        <section aria-labelledby="casino-title" className="pb-section">
          <div className={SECTION_GRID}>
            <LobbyTables heading="h2" />
            <LobbyStats release={release} />
          </div>
        </section>
      ) : null}
      {release && isBettingClosed(access) ? <ClosedDock access={access} /> : null}
    </div>
  );
}

/** What the bet index has counted so far. Hidden until it has counted a bet. */
function LobbyStats({
  release
}: {
  release: NonNullable<ReturnType<typeof useRelease>["release"]>;
}) {
  const t = useTranslations("casino.lobby.stats");
  const asset = React.useMemo(() => getDefaultCasinoPoolAssetContext(release)?.asset, [release]);
  const { data } = useCasinoStats({ asset: asset?.address });
  if (data?.source !== "postgres" || data.stats.betCount === 0) return null;

  const count = (value: number): SignedAmount => ({
    sign: "",
    whole: value.toLocaleString("en-US"),
    fraction: ""
  });
  const turnover = {
    ...splitAmount(BigInt(data.stats.turnover), data.asset.decimals, 2),
    sign: "" as const
  };
  const rows = [
    { key: "bets", value: count(data.stats.betCount) },
    { key: "players", value: count(data.stats.uniquePlayers) },
    { key: "turnover", value: turnover, symbol: data.asset.symbol }
  ] as const;
  return (
    <dl
      aria-label={t("label")}
      className="mt-12 grid grid-cols-1 gap-x-columns gap-y-6 border-t border-on-carbon-muted/30 pt-6 sm:grid-cols-3 lg:col-span-12"
    >
      {rows.map((row) => (
        <div key={row.key}>
          <dt className="text-note text-on-carbon-muted">{t(row.key)}</dt>
          <dd className="mt-2 text-price">
            <PrintedFigure value={row.value} />
            {"symbol" in row ? (
              <small className="ml-2 text-note font-semibold">{row.symbol}</small>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
