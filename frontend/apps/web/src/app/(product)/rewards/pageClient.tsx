"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { Address } from "@ssot/ssot/sdk";

import { getCasinoAccess, isBettingClosed } from "../../../app-shell/casino-access";
import { SECTION_GRID } from "../../../components/page-styles";
import { useAffiliateBets } from "../../../features/betting/useAffiliateBets";
import { RoomStrip } from "../../../features/casino/table-room/room-strip";
import { useChainName } from "../../../features/portfolio/portfolio-head";
import { EarnedSection } from "../../../features/rewards/earned-section";
import { LinkSlip } from "../../../features/rewards/link-slip";
import { ReferredSection } from "../../../features/rewards/referred-section";
import { HowSection, TermsSection } from "../../../features/rewards/terms-section";
import { useRewardPool } from "../../../features/rewards/useRewards";
import { useRelease } from "../../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../../ssot/sdk";

/** Referred bets read for the newest of them and for the players rewards may be locked for. */
const READ = 100;

/**
 * Referral rewards in Carbon copy: the offer beside the link that earns it; then, with a wallet,
 * what it has earned and from whose bets; then how a reward comes about and where its money is from.
 */
export function RewardsPageClient() {
  const t = useTranslations("rewards");
  const { release, chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  const symbol = useRewardPool()?.symbol || "USDC";
  const account = release ? sdk?.account : undefined;
  const access = getCasinoAccess(chainId);
  const bets = useAffiliateBets({ affiliate: account, chainId, limit: READ });
  const rows = bets.data?.rows;
  const players = React.useMemo(
    () => [...new Set((rows ?? []).flatMap((row) => (row.player ? [row.player as Address] : [])))],
    [rows]
  );

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <RoomStrip access={access} chainName={useChainName()} symbol={symbol} />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-12 pb-section md:pt-16`}>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">{t("title")}</h1>
            <p className="mt-6 max-w-[32em] text-lede text-on-carbon-muted">
              {release ? t("lede", { symbol }) : t("noRelease")}
            </p>
            {release && isBettingClosed(access) ? (
              <p className="mt-6 max-w-[36em]">{t("closed")}</p>
            ) : null}
          </div>
          {release ? (
            <div className="w-full max-w-[460px] lg:col-span-5 lg:col-start-8 lg:justify-self-end">
              <LinkSlip />
            </div>
          ) : null}
        </div>
      </header>
      {release ? (
        <>
          {account ? (
            <>
              <EarnedSection players={players} />
              <ReferredSection data={bets.data} loading={bets.isLoading} />
            </>
          ) : null}
          <HowSection symbol={symbol} />
          <TermsSection />
        </>
      ) : null}
    </div>
  );
}
