"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { getCasinoAccess } from "../../app-shell/casino-access";
import { getAppChain } from "../../app-shell/chain-registry";
import { WALLET_NAV } from "../../app-shell/site-nav";
import { requestWalletConnect } from "../../app-shell/wallet-connect-events";
import { PAPER_BUTTON, SECTION_GRID } from "../../components/page-styles";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../ssot/sdk";
import { RoomStrip } from "../casino/table-room/room-strip";
import { FOCUS_ON_CARBON } from "../casino/table-room/styles";

export function useChainName() {
  const { chainId } = useRelease();
  return getAppChain(chainId)?.name ?? String(chainId);
}

/**
 * The carbon head of the player's own pages: the site-state strip, the three pages of the wallet
 * menu, the title, and paper on the right when the page has some. Without a wallet it asks for one.
 */
export function PortfolioHead({
  title,
  lede,
  connect,
  children,
  paper
}: {
  title: string;
  lede: React.ReactNode;
  /** The lede without a wallet; a page that needs none leaves it out. */
  connect?: string;
  children?: React.ReactNode;
  paper?: React.ReactNode;
}) {
  const t = useTranslations("app.walletMenu");
  const action = useTranslations("casino.table.action");
  const pathname = usePathname();
  const { chainId, release } = useRelease();
  const { sdk } = useSSOTSDK();
  const chainName = useChainName();
  const asksWallet = connect != null && !sdk?.account;

  return (
    <>
      <RoomStrip
        access={getCasinoAccess(chainId)}
        chainName={chainName}
        symbol={release?.assets[0]?.symbol ?? "USDC"}
      />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-4 pb-section`}>
          <nav aria-label={t("pages")} className="lg:col-span-12">
            <ul className="flex flex-wrap gap-x-6">
              {WALLET_NAV.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={
                      pathname === item.href
                        ? "page"
                        : item.key === "bets" && pathname.startsWith(`${item.href}/`)
                          ? true
                          : undefined
                    }
                    className={`inline-flex min-h-11 items-center text-on-carbon-muted decoration-1 underline-offset-8 hover:text-paper aria-[current]:font-semibold aria-[current]:text-paper aria-[current]:underline ${FOCUS_ON_CARBON}`}
                  >
                    {t(item.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className={paper ? "lg:col-span-6" : "lg:col-span-8"}>
            <h1 className="text-display font-extrabold text-balance break-keep">{title}</h1>
            <p className="mt-6 max-w-[34em] text-lede text-on-carbon-muted">
              {asksWallet ? connect : lede}
            </p>
            {asksWallet ? (
              <button
                type="button"
                onClick={requestWalletConnect}
                className={`mt-8 ${PAPER_BUTTON}`}
              >
                {action("connect")}
              </button>
            ) : (
              children
            )}
          </div>
          {paper ? (
            <div className="w-full max-w-[460px] lg:col-span-5 lg:col-start-8 lg:justify-self-end">
              {paper}
            </div>
          ) : null}
        </div>
      </header>
    </>
  );
}

/** Dates in the reader's language and time zone. */
export function useLocalTime(locale: string) {
  return React.useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    return (milliseconds: number) => format.format(new Date(milliseconds));
  }, [locale]);
}
