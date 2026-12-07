import * as React from "react";
import { useTranslations } from "next-intl";

import type { SSOTRelease } from "@ssot/ssot/release";

import { getExplorerAddressUrl } from "../../app-shell/chain-registry";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { shortHex } from "../assets/format";
import { useGameName } from "../casino/use-game-name";
import { FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";

/** A contract's own name; what it does is `status.contracts.roles.<key>`. */
const CONTRACTS = [
  ["gameHub", "GameHub"],
  ["settlementRouter", "SettlementRouter"],
  ["vrfHub", "VRFHub"],
  ["poolRegistry", "PoolRegistry"],
  ["refRegistry", "ReferralRegistry"],
  ["refEngine", "ReferralEngine"],
  ["governanceTimelock", "TimelockController"]
] as const;

/** Every contract the site uses on this chain, what it does and its page on the block explorer. */
export function ContractsSection({ release, chainId }: { release: SSOTRelease; chainId: number }) {
  const t = useTranslations("status.contracts");
  const gameName = useGameName();
  const rows = [
    ...release.pools.flatMap((pool) => [
      { what: t("roles.bank", { symbol: pool.symbol }), name: "Bank", address: pool.bank },
      {
        what: t("roles.vault", { symbol: pool.symbol }),
        name: "LiquidityVault",
        address: pool.vault
      }
    ]),
    ...CONTRACTS.map(([key, name]) => ({
      what: t(`roles.${key}`),
      name,
      address: release.contracts[key]
    })),
    ...release.gamesMeta.map((game) => ({
      what: t("roles.game", { game: gameName(game) ?? game.label }),
      name: "",
      address: game.module
    }))
  ];
  return (
    <section aria-labelledby="status-contracts-title" className="bg-paper pb-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="status-contracts-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">{t("lede")}</p>
        </div>
        <dl className="border-b border-thermal lg:col-span-12">
          {rows.map(({ what, name, address }) => (
            <Row key={`${what}:${address}`} what={what} name={name}>
              <Address chainId={chainId} address={address} />
            </Row>
          ))}
          <Row what={t("digest")} name="">
            {shortHex(release.releaseDigest)}
          </Row>
        </dl>
      </div>
    </section>
  );
}

function Row({ what, name, children }: { what: string; name: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-columns border-t border-thermal py-3">
      <dt>
        {what} {name ? <span className="text-note text-faded max-sm:block">{name}</span> : null}
      </dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function Address({ chainId, address }: { chainId: number; address?: string }) {
  const href = getExplorerAddressUrl(chainId, address);
  if (!href) return shortHex(address);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
    >
      {shortHex(address)}
    </a>
  );
}
