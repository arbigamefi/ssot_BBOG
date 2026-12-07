"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { Tip } from "../../components/tip";
import { DIVIDER, LINE_BUTTON, MAIN_BUTTON } from "../../components/styles";
import { exactAmount } from "../../lib/amount";
import { useChainName } from "./portfolio-head";
import { useClaimActions, type ClaimAmount, type Claims, type PoolClaims } from "./use-claims";
import { useClaimPlayerPayable } from "./use-player-payable";

function Sheet({ children }: { children: React.ReactNode }) {
  const t = useTranslations("portfolio.claims.slip");
  return (
    <article
      aria-label={t("label")}
      data-testid="claim-slip"
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("label")}</span>
      </header>
      {children}
    </article>
  );
}

function ClaimLine({
  label,
  tip,
  amount,
  symbol,
  decimals,
  action
}: {
  label: string;
  /** What the line is. */
  tip: string;
  amount: ClaimAmount;
  symbol: string;
  decimals: number;
  action?: (amountLabel: string) => React.ReactNode;
}) {
  const t = useTranslations("portfolio.claims.slip");
  const amountLabel =
    amount.value == null ? "" : `${exactAmount(amount.value, decimals)} ${symbol}`;
  return (
    <li className="py-3">
      <p className="relative text-note text-faded">
        {label}
        <Tip term={label}>{tip}</Tip>
      </p>
      <div className="mt-1 flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {amount.failed ? (
          <p role="alert">{t("unavailable")}</p>
        ) : amount.value == null ? (
          <p role="status" className="text-faded">
            {t("checking")}
          </p>
        ) : (
          <p className="text-lede font-semibold tabular-nums">{amountLabel}</p>
        )}
        {amount.value ? action?.(amountLabel) : null}
      </div>
    </li>
  );
}

/** A pool's name after its line's label, when the release has more than one. */
function usePoolLabel(many: boolean) {
  const t = useTranslations("portfolio.claims.slip");
  return (label: string, pool: PoolClaims) =>
    many ? t("pooled", { label, symbol: pool.symbol, id: pool.poolId }) : label;
}

/** Everything the wallet can claim now, each with its own button, then what is still to come. */
export function ClaimSlip({ claims }: { claims: Claims }) {
  const t = useTranslations("portfolio.claims");
  const action = useTranslations("casino.table.action");
  const { readOnly } = useRelease();
  const { wrongNetwork, switchNetwork } = useSSOTSDK();
  const chain = useChainName();
  const poolLabel = usePoolLabel(claims.pools.length > 1);
  const actions = useClaimActions();
  const blocked = Boolean(readOnly || wrongNetwork || actions.sending);
  const later = claims.pools.filter((pool) => (pool.vesting ?? 0n) + (pool.locked ?? 0n) > 0n);
  if (!claims.account) return null;

  return (
    <Sheet>
      {wrongNetwork && !readOnly ? (
        <div className="mt-4">
          <p className="mb-3 border-l-2 border-ink pl-4 text-note">
            {t("slip.network", { chain })}
          </p>
          <button type="button" onClick={switchNetwork} className={`${MAIN_BUTTON} w-full`}>
            {action("switchNetwork", { chain })}
          </button>
        </div>
      ) : readOnly ? (
        <p role="status" className="mt-4 border-l-2 border-ink pl-4 text-note">
          {t("slip.readOnly")}
        </p>
      ) : null}
      <ul className="mt-3 divide-y-2 divide-dashed divide-thermal">
        {claims.pools.map((pool) => (
          <PayableLine
            key={`payable-${pool.poolId}`}
            label={poolLabel(t("kinds.payable.title"), pool)}
            pool={pool}
            player={claims.account!}
            blocked={blocked}
          />
        ))}
        {claims.pools.map((pool) => (
          <ClaimLine
            key={`rewards-${pool.poolId}`}
            label={poolLabel(t("kinds.rewards.title"), pool)}
            tip={t("kinds.rewards.detail")}
            amount={pool.rewards}
            symbol={pool.symbol}
            decimals={pool.decimals}
            action={(amountLabel) => (
              <button
                type="button"
                disabled={blocked}
                aria-label={t("payable.claim", { amount: amountLabel })}
                onClick={() =>
                  void actions.claimRewards(pool.poolId, pool.rewards.value!, amountLabel)
                }
                className={LINE_BUTTON}
              >
                {t(actions.sending ? "payable.claiming" : "slip.claim")}
              </button>
            )}
          />
        ))}
        <ClaimLine
          label={t("kinds.fee.title")}
          tip={t("kinds.fee.detail")}
          amount={claims.fee}
          symbol="ETH"
          decimals={18}
          action={(amountLabel) => (
            <button
              type="button"
              disabled={blocked}
              aria-label={t("payable.claim", { amount: amountLabel })}
              onClick={() => void actions.claimFeeRefund(amountLabel)}
              className={LINE_BUTTON}
            >
              {t(actions.sending ? "payable.claiming" : "slip.claim")}
            </button>
          )}
        />
      </ul>
      {later.length > 0 ? (
        <>
          <hr className={DIVIDER} />
          <p className="font-semibold">{t("slip.later")}</p>
          <ul className="mt-2">
            {later.map((pool) => (
              <LaterLines
                key={pool.poolId}
                pool={pool}
                label={poolLabel}
                blocked={blocked}
                onRelease={() => void actions.releaseRewards(pool.poolId)}
              />
            ))}
          </ul>
        </>
      ) : null}
    </Sheet>
  );
}

function PayableLine({
  label,
  pool,
  player,
  blocked
}: {
  label: string;
  pool: PoolClaims;
  player: `0x${string}`;
  blocked: boolean;
}) {
  const t = useTranslations("portfolio.claims");
  const { chainId } = useRelease();
  const amount = pool.payable.value;
  const { claim, claiming } = useClaimPlayerPayable({
    chainId,
    poolId: pool.poolId,
    player,
    amountLabel: amount == null ? "" : `${exactAmount(amount, pool.decimals)} ${pool.symbol}`
  });
  return (
    <ClaimLine
      label={label}
      tip={t("kinds.payable.detail")}
      amount={pool.payable}
      symbol={pool.symbol}
      decimals={pool.decimals}
      action={(amountLabel) => (
        <button
          type="button"
          disabled={blocked || claiming}
          aria-label={t("payable.claim", { amount: amountLabel })}
          onClick={() => void claim()}
          className={LINE_BUTTON}
        >
          {t(claiming ? "payable.claiming" : "slip.claim")}
        </button>
      )}
    />
  );
}

/** Rewards that are the wallet's but not claimable yet. */
function LaterLines({
  pool,
  label,
  blocked,
  onRelease
}: {
  pool: PoolClaims;
  label: (text: string, pool: PoolClaims) => string;
  blocked: boolean;
  onRelease: () => void;
}) {
  const t = useTranslations("portfolio.claims");
  const money = (value: bigint) => `${exactAmount(value, pool.decimals)} ${pool.symbol}`;
  const rows = [
    ["vesting", pool.vesting],
    ["locked", pool.locked]
  ] as const;
  return (
    <>
      {rows.map(([key, value]) =>
        value ? (
          <li key={key} className="relative flex items-baseline gap-2 py-1">
            <span>
              {label(t(`kinds.${key}.title`), pool)}
              <Tip term={t(`kinds.${key}.title`)}>{t(`kinds.${key}.detail`)}</Tip>
            </span>
            <span aria-hidden="true" className="print-leader" />
            <span className="text-right font-semibold whitespace-nowrap tabular-nums">
              {money(value)}
            </span>
          </li>
        ) : null
      )}
      {pool.releasable ? (
        <li className="mt-2">
          <button
            type="button"
            disabled={blocked}
            onClick={onRelease}
            className={`${LINE_BUTTON} w-full`}
          >
            {t("slip.release", { amount: money(pool.releasable) })}
          </button>
        </li>
      ) : null}
    </>
  );
}

/** The portfolio's summary of the same slip: what waits, and the way to it. */
export function ClaimSummary({ claims, footer }: { claims: Claims; footer: React.ReactNode }) {
  const t = useTranslations("portfolio");
  const poolLabel = usePoolLabel(claims.pools.length > 1);
  if (!claims.account) return null;
  const rows = [
    ...claims.pools.flatMap((pool) => [
      {
        key: `payable-${pool.poolId}`,
        label: poolLabel(t("claims.kinds.payable.title"), pool),
        amount: pool.payable.value,
        ...unit(pool)
      },
      {
        key: `rewards-${pool.poolId}`,
        label: poolLabel(t("claims.kinds.rewards.title"), pool),
        amount: pool.rewards.value,
        ...unit(pool)
      }
    ]),
    {
      key: "fee",
      label: t("claims.kinds.fee.title"),
      amount: claims.fee.value,
      symbol: "ETH",
      decimals: 18
    }
  ].filter((row) => (row.amount ?? 0n) > 0n);
  return (
    <Sheet>
      <p className="mt-4 text-lede font-semibold">{t("overview.claims.title")}</p>
      <hr className={DIVIDER} />
      {rows.length > 0 ? (
        <ul>
          {rows.map((row) => (
            <li key={row.key} className="flex items-baseline gap-2 py-1">
              <span>{row.label}</span>
              <span aria-hidden="true" className="print-leader" />
              <span className="text-right font-semibold whitespace-nowrap tabular-nums">
                {exactAmount(row.amount!, row.decimals)} {row.symbol}
              </span>
            </li>
          ))}
        </ul>
      ) : claims.complete ? (
        <p>{t("overview.claims.nothing")}</p>
      ) : claims.failed ? null : (
        <p role="status" className="text-faded">
          {t("claims.slip.checking")}
        </p>
      )}
      {claims.failed ? (
        <p role="alert" className="mt-2 text-note">
          {t("overview.claims.failed")}
        </p>
      ) : null}
      <div className="mt-5 grid">{footer}</div>
    </Sheet>
  );
}

function unit(pool: PoolClaims) {
  return { symbol: pool.symbol, decimals: pool.decimals };
}
