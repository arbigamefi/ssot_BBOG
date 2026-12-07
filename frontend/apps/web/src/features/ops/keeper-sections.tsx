import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import type { SSOTRelease } from "@ssot/ssot/release";

import { ExplorerAddress, Fact, FactList } from "../../components/fact-list";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { formatLocalDateTime } from "../../i18n/format";
import type { KeeperHealthSnapshot, KeeperPoolHealth } from "../../server/ops/keeper-health";
import { formatTokenAmount } from "../assets/format";
import { FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";
import { buildReceiptPath } from "../receipt/receipt-path";

function Section({
  id,
  title,
  lede,
  children
}: {
  id: string;
  title: string;
  lede?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`${SECTION_GRID} pb-section`}>
      <div className="mb-head lg:col-span-4">
        <h2 id={id} className={HEADING}>
          {title}
        </h2>
        {lede ? <p className="mt-4 max-w-[30em] text-faded">{lede}</p> : null}
      </div>
      <div className="lg:col-span-8">{children}</div>
    </section>
  );
}

/** Who the keeper is, and the last bets it handled. A failure's own words stay in the raw report. */
export function KeeperSection({
  snapshot,
  chainId
}: {
  snapshot: KeeperHealthSnapshot;
  chainId: number;
}) {
  const t = useTranslations("ops.keeper");
  const locale = useLocale();
  const at = (iso: string) => {
    const time = Date.parse(iso);
    return Number.isNaN(time) ? "—" : formatLocalDateTime(time / 1000, locale);
  };
  const bet = (betId?: string, iso?: string) =>
    betId && iso ? (
      <>
        <Link
          href={buildReceiptPath({ betId, chainId, gameHub: snapshot.gameHub })}
          className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
        >
          {t("bet", { betId })}
        </Link>{" "}
        <span className="text-note font-normal text-faded max-sm:block">{at(iso)}</span>
      </>
    ) : (
      t("none")
    );
  const sum = (counts?: Record<string, number>) =>
    Object.values(counts ?? {}).reduce((total, count) => total + count, 0);

  return (
    <Section id="ops-keeper-title" title={t("title")} lede={t("lede")}>
      <FactList>
        <Fact what={t("wallet")} note={t(`role.${snapshot.role}`)}>
          <ExplorerAddress chainId={chainId} address={snapshot.keeper} />
        </Fact>
        <Fact what={t("since")}>{at(snapshot.startedAt)}</Fact>
        <Fact what={t("picked")}>{bet(snapshot.lastEnqueued?.betId, snapshot.lastEnqueuedAt)}</Fact>
        <Fact what={t("settled")}>
          {bet(snapshot.lastFinalizeSuccess?.betId, snapshot.lastFinalizeSuccessAt)}
        </Fact>
        <Fact what={t("failed")}>
          {bet(snapshot.lastFinalizeFailure?.betId, snapshot.lastFinalizeFailureAt)}
        </Fact>
        <Fact what={t("unsettled")}>{snapshot.voids?.candidateCount ?? 0}</Fact>
        {snapshot.rpc ? (
          <Fact what={t("calls")}>
            {t("callsValue", {
              count: sum(snapshot.rpc.lastMinute),
              failed: sum(snapshot.rpc.errorsLastMinute)
            })}
          </Fact>
        ) : null}
      </FactList>
      <p className="mt-6">
        <a
          href={`/ops/casino-keeper-health.json?chainId=${chainId}`}
          className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
        >
          {t("data")}
        </a>
      </p>
    </Section>
  );
}

/** Each house pool as its contracts report it. */
export function PoolsSection({
  pools,
  release,
  chainId
}: {
  pools: KeeperPoolHealth[];
  release: SSOTRelease;
  chainId: number;
}) {
  const t = useTranslations("ops.pools");
  return (
    <Section id="ops-pools-title" title={t("title")} lede={t("lede")}>
      <div className="grid gap-y-10">
        {pools.map((pool) => {
          const asset = release.pools.find(
            ({ bank }) => bank.toLowerCase() === pool.bank.toLowerCase()
          );
          const symbol = asset?.symbol ?? "";
          const amount = (value?: string) =>
            value == null ? "—" : formatTokenAmount(BigInt(value), asset?.decimals ?? 6, symbol, 2);
          const state = (value: boolean | undefined, yes: string, no: string) =>
            value == null ? "—" : t(value ? yes : no);
          return (
            <div key={pool.bank}>
              <h3 className="mb-3 text-lede font-semibold">{t("pool", { symbol })}</h3>
              <FactList>
                <Fact what={t("deposits")} note={t("vault")}>
                  {amount(pool.L)}
                </Fact>
                <Fact what={t("held")} note={t("bank")}>
                  {amount(pool.bankCash)}
                </Fact>
                <Fact what={t("reserved")}>{amount(pool.R)}</Fact>
                <Fact what={t("openBets")}>
                  {pool.openHolds != null && pool.maxOpenHolds != null
                    ? t("openBetsValue", { open: pool.openHolds, max: pool.maxOpenHolds })
                    : "—"}
                </Fact>
                <Fact what={t("betting")}>{state(pool.paused, "paused", "open")}</Fact>
                <Fact what={t("accounts")}>
                  {state(pool.accountingValid, "balanced", "broken")}
                </Fact>
                <Fact what={t("contract")}>
                  <ExplorerAddress chainId={chainId} address={pool.bank} />
                </Fact>
              </FactList>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/** How far the keeper has read the chain for each of its jobs. */
export function ScansSection({ snapshot }: { snapshot: KeeperHealthSnapshot }) {
  const t = useTranslations("ops.scans");
  const number = new Intl.NumberFormat(useLocale());
  const payables = snapshot.payables ?? [];
  const scans = [
    { key: "bets", through: snapshot.lastScannedBlock, end: undefined },
    { key: "recovery", through: snapshot.casinoRecoveryScannedThrough, end: undefined },
    ...payables.map(({ scannedThrough, finalizedBlock }) => ({
      key: "payouts",
      through: scannedThrough,
      end: finalizedBlock
    })),
    {
      key: "liquidity",
      through: snapshot.vaultProviderLedger?.scannedThrough,
      end: snapshot.vaultProviderLedger?.finalizedBlock
    },
    {
      key: "governance",
      through: snapshot.governance?.scannedThrough,
      end: snapshot.governance?.finalizedBlock
    }
  ];
  return (
    <Section id="ops-scans-title" title={t("title")} lede={t("lede")}>
      <FactList>
        {scans.map(({ key, through, end }, index) => {
          const behind = through && end ? BigInt(end) - BigInt(through) : 0n;
          return (
            <Fact
              key={`${key}:${index}`}
              what={t(key)}
              note={behind > 0n ? t("behind", { blocks: number.format(behind) }) : undefined}
            >
              {through ? number.format(BigInt(through)) : "—"}
            </Fact>
          );
        })}
      </FactList>
    </Section>
  );
}
