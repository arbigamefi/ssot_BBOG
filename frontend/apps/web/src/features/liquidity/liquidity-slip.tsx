"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { NFT_WITHDRAWAL_ONE, type DomainDepositPosition } from "@ssot/ssot/domain";

import { getAppChain } from "../../app-shell/chain-registry";
import { requestWalletConnect } from "../../app-shell/wallet-connect-events";
import { formatLocalDateTime } from "../../i18n/format";
import { formatUnits } from "../betting/model/units";
import { DIVIDER, LINE_BUTTON, LINK, MAIN_BUTTON } from "../casino/table-room/styles";
import { PrintedFigure } from "../receipt/printed-figure";
import { splitAmount } from "../receipt/receipt";
import { formatTokenAmount } from "../assets/format";
import type { DepositBlock } from "./slip-model";
import type { LiquidityPool, SlipMode } from "./useLiquidityPool";

const MODES: readonly SlipMode[] = ["deposit", "withdraw"];
const FOCUS_INSIDE =
  "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink";
/** Withdrawal shares offered next to the most that can be withdrawn now. */
const SHARES = ["25", "50"] as const;

/** The paper a liquidity provider fills in: a deposit, or a withdrawal from one deposit NFT. */
export function LiquiditySlip({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.slip");
  const tabs = React.useRef<Record<SlipMode, HTMLButtonElement | null>>({
    deposit: null,
    withdraw: null
  });
  const { mode, setMode, busy } = pool;
  const move = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = mode === "deposit" ? "withdraw" : "deposit";
    setMode(next);
    tabs.current[next]?.focus();
  };

  return (
    <article
      id="liquidity-slip"
      aria-label={t("label")}
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("label")}</span>
      </header>

      <div
        role="tablist"
        aria-label={t("mode")}
        onKeyDown={move}
        className="mt-4 grid grid-cols-2 gap-1 rounded-sheet border border-ink p-1"
      >
        {MODES.map((item) => (
          <button
            key={item}
            ref={(element) => {
              tabs.current[item] = element;
            }}
            type="button"
            role="tab"
            id={`liquidity-tab-${item}`}
            aria-selected={mode === item}
            aria-controls="liquidity-panel"
            tabIndex={mode === item ? 0 : -1}
            disabled={busy}
            onClick={() => setMode(item)}
            className={`min-h-11 rounded-print px-3 font-semibold aria-selected:bg-ink aria-selected:text-paper hover:not-aria-selected:underline ${FOCUS_INSIDE}`}
          >
            {t(item)}
          </button>
        ))}
      </div>

      <div id="liquidity-panel" role="tabpanel" aria-labelledby={`liquidity-tab-${mode}`}>
        <PoolChoice pool={pool} />
        {mode === "deposit" ? <DepositPanel pool={pool} /> : <WithdrawPanel pool={pool} />}
      </div>

      <p className="mt-4 text-note">
        <button
          type="button"
          disabled={busy}
          onClick={pool.refresh}
          className={`${LINK} ${FOCUS_INSIDE}`}
        >
          {t("refresh")}
        </button>
      </p>
    </article>
  );
}

function PoolChoice({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.slip");
  if (pool.pools.length < 2) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-4">
      <label htmlFor="liquidity-pool" className="font-semibold">
        {t("pool")}
      </label>
      <select
        id="liquidity-pool"
        value={pool.poolKey}
        disabled={pool.busy}
        onChange={(event) => pool.selectPool(event.target.value)}
        className={`min-h-10 min-w-0 rounded-print border border-faded bg-transparent px-3 font-semibold text-carbon ${FOCUS_INSIDE}`}
      >
        {pool.pools.map((item) => (
          <option key={item.key} value={item.key}>
            {t("poolOption", { symbol: item.symbol, id: item.poolId })}
          </option>
        ))}
      </select>
    </div>
  );
}

function SlipLine({ label, value }: { label: string; value: string }) {
  return (
    <li className="flex items-baseline gap-2 py-1">
      <span>{label}</span>
      <span aria-hidden="true" className="print-leader" />
      <span className="text-right font-semibold whitespace-nowrap tabular-nums">{value}</span>
    </li>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mb-3 border-l-2 border-ink pl-4 text-note">
      {children}
    </p>
  );
}

/** The slip's one field with its main button in the same frame, as on the bet slip. */
function FieldRow({ bad, children }: { bad: boolean; children: React.ReactNode }) {
  return (
    <div
      className={`flex flex-wrap gap-1 rounded-sheet border-ink max-md:[&>*:last-child]:flex-[1_0_auto] ${
        bad ? "border-2 p-[3px]" : "border p-1"
      }`}
    >
      {children}
    </div>
  );
}

const FIELD = `h-14 min-w-0 flex-1 rounded-print bg-transparent pr-1 pl-3 text-lede font-semibold text-carbon tabular-nums disabled:text-faded ${FOCUS_INSIDE}`;

function MainButton({
  label,
  sub,
  onClick
}: {
  label: string;
  sub?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`${MAIN_BUTTON} md:min-w-40`}
    >
      <b className="font-semibold">{label}</b>
      {sub ? (
        <>
          {" "}
          <small className="text-note font-normal opacity-80">{sub}</small>
        </>
      ) : null}
    </button>
  );
}

/** The button every mode shows while a wallet prompt or a block is pending, or a wallet is missing. */
function WalletButton({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.action");
  const action = useTranslations("casino.table.action");
  const chain = getAppChain(pool.chainId)?.name ?? String(pool.chainId);
  if (pool.busy) return <MainButton label={t(pool.confirming ? "confirming" : "wallet")} />;
  if (pool.wrongNetwork)
    return <MainButton label={action("switchNetwork", { chain })} onClick={pool.switchNetwork} />;
  return <MainButton label={action("connect")} onClick={requestWalletConnect} />;
}

function DepositPanel({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.slip");
  const action = useTranslations("liquidity.action");
  const { deposit, symbol, decimals, busy } = pool;
  const { block } = deposit;
  const walletFirst = busy || block?.kind === "network" || block?.kind === "connect";
  const bad = block?.kind === "amount" || block?.kind === "balance";
  const ready =
    pool.writable && pool.snapshot?.riskInPaused === false && !block && deposit.assets != null;
  const money = (value: bigint | undefined) => formatTokenAmount(value, decimals, symbol, 6);

  return (
    <>
      <p className="mt-4 text-lede font-semibold">{t("depositTitle", { symbol })}</p>
      <p className="mt-1 text-note">{t("worst")}</p>
      <hr className={DIVIDER} />
      <ul>
        <SlipLine label={t("lines.receive")} value={t("lines.oneNft")} />
        <SlipLine label={t("lines.locked")} value={t("lines.hours")} />
        <SlipLine
          label={t("lines.balance")}
          value={pool.connected ? money(deposit.balance) : "—"}
        />
      </ul>
      <hr className={DIVIDER} />
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="liquidity-amount" className="font-semibold">
          {t("amount")}
        </label>
        <button
          type="button"
          disabled={busy || !deposit.balance}
          onClick={() =>
            deposit.balance != null && deposit.setAmount(formatUnits(deposit.balance, decimals))
          }
          className={LINE_BUTTON}
        >
          {t("max")}
        </button>
      </div>
      <div className="mt-3">
        <DepositNotice block={busy ? undefined : block} pool={pool} />
        <FieldRow bad={bad}>
          <span className="flex min-w-0 flex-[1000_1_112px] items-center md:flex-1">
            <input
              id="liquidity-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              disabled={busy || block?.kind === "closed"}
              value={deposit.amount}
              aria-invalid={bad || undefined}
              aria-describedby="liquidity-ordering"
              onChange={(event) => deposit.setAmount(event.target.value)}
              className={`${FIELD} placeholder:text-faded`}
            />
            <span className="pr-3 text-note text-faded">{symbol}</span>
          </span>
          {walletFirst ? (
            <WalletButton pool={pool} />
          ) : (
            <MainButton
              label={action("deposit")}
              sub={ready ? money(deposit.assets ?? undefined) : undefined}
              onClick={ready ? deposit.submit : undefined}
            />
          )}
        </FieldRow>
      </div>
      <p className="mt-4 text-note text-faded">{t("depositTerms")}</p>
      <p id="liquidity-ordering" className="mt-2 text-note text-faded">
        {t("ordering")}
      </p>
    </>
  );
}

function DepositNotice({ block, pool }: { block?: DepositBlock; pool: LiquidityPool }) {
  const t = useTranslations("liquidity");
  const chain = getAppChain(pool.chainId)?.name ?? String(pool.chainId);
  if (!block || block.kind === "connect") return null;
  if (block.kind === "status") return <Notice>{t(`status.${block.status}`)}</Notice>;
  return <Notice>{t(`notice.${block.kind}`, { chain, decimals: pool.decimals })}</Notice>;
}

function WithdrawPanel({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity");
  const { withdraw, connected, symbol, decimals, busy } = pool;
  const { items, selected, quote } = withdraw;
  const chain = getAppChain(pool.chainId)?.name ?? String(pool.chainId);
  const partial =
    selected && quote?.executable && quote.percent < NFT_WITHDRAWAL_ONE
      ? selected.assets - quote.assets
      : undefined;
  const invalid = withdraw.parsedPercent == null;
  const reason = quote?.reason ?? selected?.status;
  const money = (value: bigint | undefined) => formatTokenAmount(value, decimals, symbol, 6);
  const ready =
    pool.writable &&
    Boolean(pool.snapshot) &&
    !withdraw.failed &&
    !withdraw.quotePending &&
    Boolean(quote?.executable);

  return (
    <>
      <p className="mt-4 text-lede font-semibold">{t("slip.withdrawTitle", { symbol })}</p>
      <p className="mt-1 text-note">{t("slip.withdrawTerms")}</p>
      <hr className={DIVIDER} />
      {pool.readOnly ? (
        <Notice>{t("notice.readOnly")}</Notice>
      ) : pool.wrongNetwork && !busy ? (
        <Notice>{t("notice.network", { chain })}</Notice>
      ) : null}
      {withdraw.failed ? (
        <p role="alert" className="mb-3 border-l-2 border-ink pl-4 text-note">
          {t("notice.unavailable")}
        </p>
      ) : null}
      {withdraw.loading ? (
        <p role="status" className="text-note text-faded">
          {t("loading")}
        </p>
      ) : null}
      {connected && !withdraw.loading && !withdraw.failed && items.length === 0 ? (
        <p>{t("slip.empty")}</p>
      ) : null}
      {!connected && !busy ? <p className="mb-4">{t("slip.connectHint")}</p> : null}
      {items.length > 0 ? (
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="mb-2 font-semibold">{t("slip.deposits")}</legend>
          {items.map((item) => (
            <DepositStub
              key={item.depositId.toString()}
              item={item}
              pool={pool}
              checked={selected?.depositId === item.depositId}
            />
          ))}
        </fieldset>
      ) : null}
      {withdraw.hasMore ? (
        <button
          type="button"
          disabled={withdraw.loadingMore || busy}
          onClick={withdraw.loadMore}
          className={`mt-3 text-note ${LINK} ${FOCUS_INSIDE}`}
        >
          {t(withdraw.loadingMore ? "loadingMore" : "loadMore")}
        </button>
      ) : null}

      {selected ? (
        <>
          <hr className={DIVIDER} />
          <ul>
            <SlipLine label={t("slip.lines.pays")} value={money(quote?.assets)} />
            {partial != null ? (
              <SlipLine label={t("slip.lines.stays")} value={money(partial)} />
            ) : null}
          </ul>
          <hr className={DIVIDER} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <label htmlFor="liquidity-percent" className="font-semibold">
              {t("slip.percent")}
            </label>
            <div className="flex gap-2">
              {SHARES.map((share) => (
                <button
                  key={share}
                  type="button"
                  disabled={busy}
                  onClick={() => withdraw.setPercent(share)}
                  className={LINE_BUTTON}
                >
                  {share}%
                </button>
              ))}
              <button
                type="button"
                disabled={busy || selected.maxPercent === 0n}
                onClick={() => withdraw.setPercent(formatUnits(selected.maxPercent, 10))}
                className={LINE_BUTTON}
              >
                {t("slip.max")}
              </button>
            </div>
          </div>
        </>
      ) : null}

      <div className="mt-3">
        {selected && !busy && (invalid || (reason && reason !== "ready")) ? (
          <Notice>{t(`status.${invalid ? "invalidPercent" : reason}`)}</Notice>
        ) : null}
        {selected ? (
          <FieldRow bad={invalid}>
            <span className="flex min-w-0 flex-[1000_1_112px] items-center md:flex-1">
              <input
                id="liquidity-percent"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                disabled={busy}
                value={withdraw.percent}
                aria-invalid={invalid || undefined}
                onChange={(event) => withdraw.setPercent(event.target.value)}
                className={FIELD}
              />
              <span className="pr-3 text-note text-faded">%</span>
            </span>
            {busy || pool.wrongNetwork ? (
              <WalletButton pool={pool} />
            ) : (
              <MainButton
                label={t(quote?.closeOnly ? "action.close" : "action.withdraw")}
                sub={ready && !quote?.closeOnly ? money(quote?.assets) : undefined}
                onClick={ready ? withdraw.submit : undefined}
              />
            )}
          </FieldRow>
        ) : !connected || pool.wrongNetwork ? (
          <div className="grid">
            <WalletButton pool={pool} />
          </div>
        ) : null}
      </div>
      {selected ? (
        <>
          <p className="mt-4 text-note text-faded">{t("slip.partial")}</p>
          <p className="mt-2 text-note text-faded">{t("slip.shared")}</p>
        </>
      ) : null}
    </>
  );
}

/** One deposit NFT as a ticket stub: when it unlocks on the left, what it is worth past the perforation. */
function DepositStub({
  item,
  pool,
  checked
}: {
  item: DomainDepositPosition;
  pool: LiquidityPool;
  checked: boolean;
}) {
  const t = useTranslations("liquidity.slip");
  const locale = useLocale();
  const { decimals, symbol, withdraw } = pool;
  const unlocked = item.snapshotTimestamp >= item.withdrawAfter;
  const worth = splitAmount(item.assets, decimals, Math.min(2, decimals));
  const exact = formatTokenAmount(item.assets, decimals, symbol, 6);

  return (
    <label className="relative grid min-h-22 grid-cols-[minmax(0,1fr)_auto] rounded-sheet border border-(--stub-edge) text-ink [--stub-edge:hsl(var(--thermal))] hover:[--stub-edge:hsl(var(--ink))] has-checked:[--stub-edge:hsl(var(--ink))] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
      <input
        type="radio"
        name="liquidity-deposit"
        checked={checked}
        onChange={() => withdraw.select(item.depositId)}
        aria-label={t("stubLabel", {
          id: item.depositId.toString(),
          amount: exact
        })}
        className="absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      <span className="flex items-center gap-3 py-3 pr-3 pl-4">
        <span
          aria-hidden="true"
          className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${
            checked ? "border-ink" : "border-faded"
          }`}
        >
          {checked ? <span className="size-2 rounded-full bg-ink" /> : null}
        </span>
        <span className="min-w-0">
          <span className="block font-semibold [overflow-wrap:anywhere]">
            {t("nft", { id: item.depositId.toString() })}
          </span>
          <span className="block text-note text-faded">
            {unlocked
              ? t("available", { amount: formatTokenAmount(item.maxAssets, decimals, symbol, 2) })
              : t("unlocks", { time: formatLocalDateTime(Number(item.withdrawAfter), locale) })}
          </span>
        </span>
      </span>
      <span
        title={exact}
        className="print-perforation flex min-w-32 flex-col items-center justify-center gap-0.5 px-3"
      >
        <PrintedFigure value={{ ...worth, sign: "" }} className="text-lede" />
        <small className="text-note leading-tight text-faded">{symbol}</small>
      </span>
    </label>
  );
}
