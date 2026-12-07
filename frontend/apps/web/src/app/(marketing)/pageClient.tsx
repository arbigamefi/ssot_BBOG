"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../config/casino-access";
import { getAppChain, getExplorerAddressUrl } from "../../config/chain-registry";
import { ClosedDock, GamesFloor, HomeHero, VerifyLedger } from "../../features/home/home-sections";
import { ReceiptPrinter } from "../../features/home/receipt-printer";
import { useLatestReceipts } from "../../features/home/use-latest-receipts";
import { WaysSection } from "../../features/home/ways-section";
import { InviteStrip } from "../../features/rewards/invite-strip";
import { useRelease } from "../../ssot/release/release-provider";

export function HomePageClient() {
  const t = useTranslations("home");
  const locale = useLocale();
  const { chainId, release } = useRelease();
  const access = getCasinoAccess(chainId);
  const chain = getAppChain(chainId);
  const chainName = chain?.name ?? String(chainId);
  const houseEdgeBps = release?.defaultHouseEdgeBps ?? 0;
  const houseEdgeRate = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2
  }).format(houseEdgeBps / 10_000);

  const latest = useLatestReceipts();
  const diceModule = release?.gamesMeta.find((game) => game.slug === "dice")?.module;

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <InviteStrip />
      <HomeHero
        access={access}
        chainName={chainName}
        printer={
          <ReceiptPrinter
            receipts={latest.receipts}
            status={latest.status}
            chainName={chainName}
            houseEdgeRate={houseEdgeRate}
            caption={
              chain?.environment === "testnet" ? t("receipt.captionTestnet") : t("receipt.caption")
            }
          />
        }
      />
      <GamesFloor />
      <VerifyLedger
        houseEdgeRate={houseEdgeRate}
        links={{
          results: getExplorerAddressUrl(chainId, release?.contracts.vrfHub),
          rules: getExplorerAddressUrl(chainId, diceModule),
          houseEdge: getExplorerAddressUrl(chainId, release?.contracts.gameHub),
          changes: getExplorerAddressUrl(chainId, release?.contracts.governanceTimelock)
        }}
      />
      <WaysSection closed={isBettingClosed(access)} />
      {isBettingClosed(access) ? <ClosedDock access={access} /> : null}
    </div>
  );
}
