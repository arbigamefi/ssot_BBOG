import * as React from "react";
import { useTranslations } from "next-intl";

import type { SSOTRelease } from "@ssot/ssot/release";

import { ExplorerAddress, Fact, FactList } from "../../components/fact-list";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { shortHex } from "../assets/format";
import { useGameName } from "../casino/use-game-name";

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
        <div className="lg:col-span-12">
          <FactList>
            {rows.map(({ what, name, address }) => (
              <Fact key={`${what}:${address}`} what={what} note={name}>
                <ExplorerAddress chainId={chainId} address={address} />
              </Fact>
            ))}
            <Fact what={t("digest")}>{shortHex(release.releaseDigest)}</Fact>
          </FactList>
        </div>
      </div>
    </section>
  );
}
