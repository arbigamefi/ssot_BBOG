"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../../app-shell/casino-access";
import { getAppChain } from "../../../app-shell/chain-registry";
import { TESTNET_USDC_FAUCET } from "../../../config/site";
import { getDefaultCasinoPoolAssetContext } from "../../../features/assets/pool-asset";
import { useGameStubs } from "../../../features/casino/game-stubs";
import { LobbyTables, type LobbyTable } from "../../../features/casino/lobby-tables";
import { useCasinoStats } from "../../../features/casino/useCasinoStats";
import { formatWinChance, winChanceRange } from "../../../features/casino/win-chances";
import { BettingClosed, ClosedDock } from "../../../features/home/home-sections";
import { PrintedFigure } from "../../../features/receipt/printed-figure";
import { splitAmount, type SignedAmount } from "../../../features/receipt/receipt";
import { useRelease } from "../../../ssot/release/ReleaseProvider";

const SECTION_GRID =
  "mx-auto box-content grid max-w-page grid-cols-1 gap-x-columns px-gutter lg:grid-cols-12";
const FOCUS_ON_CARBON =
  "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-paper";

/**
 * The casino lobby in Carbon copy, all on carbon. The tables are the page: one small felt table per
 * game the release ships and GameHub has not disabled, each with its win chance and what one bet
 * can return, under one line with the title and the site state. What the figures mean is printed
 * below them. No paper: paper is for the slip and the receipt in the rooms.
 */
export function CasinoLobbyClient() {
  const t = useTranslations("casino.lobby");
  const names = useTranslations("casino.room.names");
  const locale = useLocale();
  const { chainId, release } = useRelease();
  const access = getCasinoAccess(chainId);
  const chainName = getAppChain(chainId)?.name ?? String(chainId);
  const houseEdgeBps = release?.defaultHouseEdgeBps ?? 0;
  const houseEdgeRate = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2
  }).format(houseEdgeBps / 10_000);
  const stubs = useGameStubs(release?.gamesMeta, houseEdgeBps);
  const maxRounds = release?.gamesMeta.reduce((max, game) => Math.max(max, game.maxBetCount), 0);

  const tables = stubs.map((stub): LobbyTable => {
    const [low, high] = winChanceRange(stub.slug, houseEdgeBps);
    const from = formatWinChance(low, locale);
    const to = formatWinChance(high, locale);
    const name = names(stub.key);
    const line = t(`games.items.${stub.key}`);
    const multiplier = `${stub.multiplier.whole}.${stub.multiplier.fraction.padEnd(2, "0")}`;
    return {
      ...stub,
      name,
      chance: from === to ? from : t("games.range", { from, to }),
      label: t("games.label", {
        name,
        line,
        chance: from === to ? from : t("games.rangeSpoken", { from, to }),
        pays: t(stub.fixed ? "games.paysFixed" : "games.paysUpTo", { multiplier })
      })
    };
  });

  return (
    <div className="bg-carbon font-text text-body text-paper">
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
            {tables.length ? (
              <LobbyTables
                tables={tables}
                chanceLabel={t("games.chance")}
                pays={t("games.pays")}
                upTo={t("games.upTo")}
              />
            ) : (
              <p role="status" className="text-on-carbon-muted lg:col-span-8">
                {t("games.empty")}
              </p>
            )}
            <div className="mt-8 grid gap-x-columns gap-y-3 text-note text-on-carbon-muted md:grid-cols-3 lg:col-span-12">
              <p>{t("lede")}</p>
              <p>{t("games.lede", { rate: houseEdgeRate })}</p>
              {maxRounds ? <p>{t("games.note", { rounds: maxRounds })}</p> : null}
            </div>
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
