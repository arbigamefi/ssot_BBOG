"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../app-shell/casino-access";
import { getAppChain } from "../../app-shell/chain-registry";
import { useCompliance } from "../../app-shell/compliance";
import {
  HEADING,
  OUTLINE_ON_CARBON,
  PAPER_BUTTON,
  SECTION_GRID
} from "../../components/page-styles";
import {
  OFFICIAL_CHANNELS,
  SEPOLIA_CASINO_URL,
  SUPPORT_EMAIL,
  TESTNET_ETH_FAUCET,
  TESTNET_USDC_FAUCET
} from "../../config/site";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { RoomStrip } from "../casino/table-room/room-strip";
import { FOCUS_ON_CARBON, FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";

/** Questions by the moment a player asks them (`support.groups` in every locale). */
export const SUPPORT_GROUPS = [
  { key: "play", items: ["start", "funds", "wallets", "fees"] },
  { key: "bet", items: ["waiting", "late", "another", "verify", "find"] },
  { key: "money", items: ["custody", "pool", "edge", "changes"] },
  { key: "control", items: ["limits"] }
] as const;

type SupportItem = (typeof SUPPORT_GROUPS)[number]["items"][number];

/** Where an answer sends the reader; the label is `support.links.<key>`. */
const LINKS: Partial<Record<SupportItem, ReadonlyArray<{ key: string; href: string }>>> = {
  funds: [
    { key: "faucetUsdc", href: TESTNET_USDC_FAUCET },
    { key: "faucetEth", href: TESTNET_ETH_FAUCET }
  ],
  waiting: [{ key: "status", href: "/status" }],
  late: [{ key: "terms", href: "/legal/terms" }],
  find: [
    { key: "bets", href: "/portfolio/activity" },
    { key: "claims", href: "/portfolio/claims" }
  ],
  pool: [{ key: "liquidity", href: "/liquidity" }],
  changes: [{ key: "changes", href: "/status#changes" }]
};

/**
 * Help in Carbon copy: every answer in the open, so the page can be searched and linked to, then the
 * support address and the official channels.
 */
export function SupportPage() {
  const t = useTranslations("support");
  const { chainId, release } = useRelease();
  const { openRgDialog } = useCompliance();
  const access = getCasinoAccess(chainId);
  const closed = isBettingClosed(access);
  const chain = getAppChain(chainId)?.name ?? String(chainId);
  const symbol = release?.pools[0]?.symbol ?? "USDC";

  const linksFor = (item: SupportItem) =>
    item === "start"
      ? [closed ? { key: "testnet", href: SEPOLIA_CASINO_URL } : { key: "games", href: "/casino" }]
      : (LINKS[item] ?? []);

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <RoomStrip access={access} chainName={chain} symbol={symbol} />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-12 pb-section md:pt-16`}>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">{t("title")}</h1>
            <p className="mt-6 max-w-[32em] text-lede text-on-carbon-muted">{t("lede")}</p>
          </div>
          <nav aria-label={t("onPage")} className="lg:col-span-5 lg:col-start-8">
            <ul className="border-b border-rule-carbon">
              {[...SUPPORT_GROUPS.map((group) => group.key), "contact" as const].map((key) => (
                <li key={key} className="border-t border-rule-carbon">
                  <a
                    href={`#${key}`}
                    className={`flex min-h-12 items-center font-semibold decoration-1 underline-offset-4 hover:underline ${FOCUS_ON_CARBON}`}
                  >
                    {key === "contact" ? t("contact.title") : t(`groups.${key}`)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <div className="grid gap-section py-section">
        {SUPPORT_GROUPS.map((group) => (
          <section
            key={group.key}
            id={group.key}
            aria-labelledby={`support-${group.key}`}
            className="scroll-mt-6"
          >
            <div className={SECTION_GRID}>
              <h2 id={`support-${group.key}`} className={`mb-head lg:col-span-8 ${HEADING}`}>
                {t(`groups.${group.key}`)}
              </h2>
              <div className="border-b border-thermal lg:col-span-12">
                {group.items
                  .filter((item) => item !== "funds" || access === "testnet")
                  .map((item) => (
                    <div
                      key={item}
                      id={item}
                      className="grid scroll-mt-6 grid-cols-1 gap-x-columns gap-y-2 border-t border-thermal py-6 lg:grid-cols-12"
                    >
                      <h3 className="text-lede font-semibold text-balance lg:col-span-4">
                        {t(`items.${item}.q`, { chain })}
                      </h3>
                      <div className="max-w-[46em] lg:col-span-8">
                        <p className="text-faded">
                          {item === "start" && closed
                            ? t("items.start.closed")
                            : t(`items.${item}.a`, { chain, symbol })}
                        </p>
                        <Answers links={linksFor(item)} />
                        {item === "limits" ? (
                          <button
                            type="button"
                            onClick={openRgDialog}
                            className={`mt-3 text-ink ${LINK} ${FOCUS_ON_PAPER}`}
                          >
                            {t("links.limits")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </section>
        ))}
      </div>

      <section
        id="contact"
        aria-labelledby="support-contact"
        className="bg-carbon py-section text-paper"
      >
        <div className={SECTION_GRID}>
          <div className="lg:col-span-7">
            <h2 id="support-contact" className={HEADING}>
              {t("contact.title")}
            </h2>
            <p className="mt-4 max-w-[34em] text-lede text-on-carbon-muted">{t("contact.lede")}</p>
            <p className="mt-8 flex flex-wrap gap-3">
              <a href={`mailto:${SUPPORT_EMAIL}`} className={PAPER_BUTTON}>
                {SUPPORT_EMAIL}
              </a>
              <a
                href={OFFICIAL_CHANNELS.telegram}
                target="_blank"
                rel="noreferrer noopener"
                className={OUTLINE_ON_CARBON}
              >
                {t("contact.telegram")}
              </a>
              <a
                href={OFFICIAL_CHANNELS.x}
                target="_blank"
                rel="noreferrer noopener"
                className={OUTLINE_ON_CARBON}
              >
                {t("contact.x")}
              </a>
            </p>
            <p className="mt-8 max-w-[40em] text-on-carbon-muted">{t("contact.safety")}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function Answers({ links }: { links: ReadonlyArray<{ key: string; href: string }> }) {
  const t = useTranslations("support.links");
  if (links.length === 0) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
      {links.map(({ key, href }) =>
        href.startsWith("/") ? (
          <Link key={key} href={href} className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
            {t(key)}
          </Link>
        ) : (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
          >
            {t(key)}
          </a>
        )
      )}
    </p>
  );
}
