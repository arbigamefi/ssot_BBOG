"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DepositCursor, DomainError } from "@ssot/ssot";
import { toast } from "@ssot/ui";

import { isLpDepositEnabledForChain } from "../../app-shell/casino-access";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../ssot/sdk";
import { getPoolAssetContext, type PoolAssetContext } from "../assets/pool-asset";
import { parseDecimalToUnits } from "../betting/model/units";
import { thrownErrorMessage, TxCopyError, txErrorMessage } from "../tx/tx-error-copy";
import { useDirectTxAction, useSequencedTxAction } from "../tx/useDirectTxAction";
import { depositBlock, parseDepositAmount, parseWithdrawalPercent } from "./slip-model";
import { useProviderLedger } from "./useProviderLedger";

export type SlipMode = "deposit" | "withdraw";

/** SDK codes with copy of their own on this page. */
const ERROR_COPY: Readonly<Record<string, string>> = {
  NOT_DEPOSIT_OWNER: "liquidity.errors.ownerChanged",
  INSUFFICIENT_FREE_CAPITAL: "liquidity.status.insufficientFreeCapital",
  LP_UNAVAILABLE: "liquidity.notice.unavailable",
  NFT_WITHDRAWAL_UNAVAILABLE: "liquidity.notice.unavailable"
};

// The flows are tracked by journal action; the slip prints their progress as one line.
const DEPOSIT_STEPS = [
  { key: "preflight", title: "preflight" },
  { key: "approve", title: "approve", action: "APPROVE_DEPOSIT", optional: true },
  { key: "deposit", title: "deposit", action: "DEPOSIT" }
];
const WITHDRAW_LABELS = { preflight: "preflight", submit: "submit", confirm: "confirm" };

/**
 * The liquidity page's controller: the chosen house pool, its snapshot at one block, the wallet's
 * deposit NFTs and withdrawal quote read at that block, and the deposit and withdrawal flows with
 * their fresh checks before every signature. The page renders from it and never changes a flow.
 */
export function useLiquidityPool() {
  const t = useTranslations();
  const { release, readOnly, chainId } = useRelease();
  const { sdk, ready, wrongNetwork, switchNetwork } = useSSOTSDK();
  const queryClient = useQueryClient();
  const contexts = React.useMemo(
    () =>
      release?.pools
        .map((pool) => getPoolAssetContext(release, pool))
        .filter((context): context is PoolAssetContext =>
          Boolean(context?.bank && context.pool.vault)
        ) ?? [],
    [release]
  );
  const scope = `${chainId}:${release?.releaseDigest ?? ""}:${sdk?.account ?? ""}`;
  const [selection, setSelection] = React.useState<{ scope: string; key: string }>();
  const keyOf = (context: PoolAssetContext) =>
    `${context.poolId}:${context.bank}:${context.pool.vault}`;
  const context =
    (selection?.scope === scope
      ? contexts.find((item) => keyOf(item) === selection.key)
      : undefined) ?? contexts[0];
  const poolId = context?.poolId;
  const poolKey = context ? keyOf(context) : "";
  const decimals = context?.asset.decimals ?? 6;
  const symbol = context?.asset.symbol ?? "";
  const [mode, setMode] = React.useState<SlipMode>("deposit");
  const [input, setInput] = React.useState({ scope: "", amount: "" });
  const inputScope = `${scope}:${poolKey}`;
  const amount = input.scope === inputScope ? input.amount : "";
  const setAmount = (value: string) => setInput({ scope: inputScope, amount: value });
  const [withdrawal, setWithdrawal] = React.useState<{
    scope: string;
    id: bigint;
    percent: string;
  }>();
  const inFlight = React.useRef(false);
  const [submitting, setSubmitting] = React.useState(false);
  const enabled = Boolean(sdk && ready && poolId && context);
  const snapshotQuery = useQuery({
    queryKey: ["ssot", "liquidity", "snapshot", scope, poolKey],
    enabled,
    queryFn: async () => {
      const value = await sdk!.bank.getSnapshot(poolId!);
      if (
        value.bank.toLowerCase() !== context!.bank ||
        value.vault.toLowerCase() !== context!.pool.vault!.toLowerCase()
      )
        throw new Error(t("liquidity.notice.unavailable"));
      return value;
    },
    staleTime: 10_000,
    refetchInterval: 15_000
  });
  const snapshot = snapshotQuery.error ? undefined : snapshotQuery.data;
  const deposits = useInfiniteQuery({
    queryKey: ["ssot", "liquidity", "deposits", inputScope, snapshot?.updatedAtBlock.toString()],
    enabled: Boolean(enabled && sdk?.account && snapshot),
    initialPageParam: undefined as DepositCursor | undefined,
    queryFn: ({ pageParam }) =>
      sdk!.vault.getDeposits(poolId!, sdk!.account!, {
        cursor: pageParam,
        limit: 25,
        blockNumber: snapshot!.updatedAtBlock
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 10_000
  });
  const items = deposits.error ? [] : (deposits.data?.pages.flatMap((page) => page.items) ?? []);
  const selected =
    (withdrawal?.scope === inputScope
      ? items.find((item) => item.depositId === withdrawal.id)
      : undefined) ?? items[0];
  const percent =
    withdrawal?.scope === inputScope && selected?.depositId === withdrawal.id
      ? withdrawal.percent
      : "100";
  const parsedPercent = parseWithdrawalPercent(percent);
  const setPercent = (value: string) => {
    if (selected) setWithdrawal({ scope: inputScope, id: selected.depositId, percent: value });
  };
  const quoteQuery = useQuery({
    queryKey: [
      "ssot",
      "liquidity",
      "withdrawQuote",
      inputScope,
      selected?.depositId.toString(),
      parsedPercent?.toString(),
      snapshot?.updatedAtBlock.toString()
    ],
    enabled: Boolean(enabled && snapshot && selected && parsedPercent != null),
    queryFn: () =>
      sdk!.vault.quoteWithdrawal(poolId!, selected!.depositId, parsedPercent!, {
        blockNumber: snapshot!.updatedAtBlock
      }),
    staleTime: 10_000
  });
  const quote = quoteQuery.error || parsedPercent == null ? undefined : quoteQuery.data;
  const wallet = useQuery({
    queryKey: ["ssot", "liquidity", "wallet", inputScope],
    enabled: Boolean(enabled && sdk?.account),
    queryFn: () => sdk!.bank.getAssetBalance(context!.asset.address, sdk!.account!),
    refetchInterval: 15_000
  });
  const ledger = useProviderLedger({
    sdk,
    poolId,
    enabled: Boolean(snapshot),
    endBlock: snapshot?.updatedAtBlock
  });
  const depositFlow = useSequencedTxAction({
    finalAction: "DEPOSIT",
    errorMessage: t("liquidity.toast.failed"),
    steps: DEPOSIT_STEPS
  });
  const withdrawalFlow = useDirectTxAction({
    action: "WITHDRAW",
    labels: WITHDRAW_LABELS,
    errorMessage: t("liquidity.toast.failed")
  });
  const currentFlow = mode === "deposit" ? depositFlow : withdrawalFlow;
  const busy = submitting || depositFlow.busy || withdrawalFlow.busy;
  // ADR-0037 §9 D1: LPs deposit while the pool is registered but betting has not started; only the
  // Bank pause (riskInPaused) closes deposits on-chain.
  const depositsEnabled = isLpDepositEnabledForChain(chainId);
  // SDK results and our own refusals (TxCopyError) carry a code; no thrown text reaches the toast.
  const errorCopy = (error: DomainError | undefined) => txErrorMessage(t, error, ERROR_COPY);
  const writable = Boolean(ready && sdk?.account && poolId && !readOnly);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ssot", "liquidity"] }),
      queryClient.invalidateQueries({ queryKey: ["ssot", "account", "assets"] }),
      queryClient.invalidateQueries({ queryKey: ["ssot", "landing", "asset-overview"] })
    ]);

  const submit = async (action: "deposit" | "withdraw") => {
    if (inFlight.current || busy || !writable || !sdk?.account || !poolId || !context) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      const account = sdk.account;
      const result =
        action === "deposit"
          ? await depositFlow.execute(async () => {
              if (!depositsEnabled) throw new TxCopyError("liquidity.notice.closed");
              let assets: bigint;
              try {
                assets = parseDecimalToUnits(amount, decimals);
              } catch {
                throw new TxCopyError("app.txErrors.invalidAmount", { decimals });
              }
              if (assets <= 0n) throw new TxCopyError("liquidity.errors.positiveAmount");
              const [fresh, balance] = await Promise.all([
                sdk.bank.getSnapshot(poolId),
                sdk.bank.getAssetBalance(context.asset.address, account)
              ]).catch(() => {
                // A failed read never reaches the toast as provider text.
                throw new TxCopyError("liquidity.notice.unavailable");
              });
              if (fresh.riskInPaused) throw new TxCopyError("liquidity.notice.paused");
              if (fresh.lpStatus !== "ready")
                throw new TxCopyError(`liquidity.status.${fresh.lpStatus}`);
              if (assets > balance)
                throw new TxCopyError("liquidity.errors.insufficientWalletBalance");
              return sdk.vault.addDeposit(poolId, assets, account);
            })
          : await withdrawalFlow.execute(async () => {
              if (!selected || parsedPercent == null)
                throw new TxCopyError("liquidity.status.invalidPercent");
              const fresh = await sdk.vault
                .quoteWithdrawal(poolId, selected.depositId, parsedPercent)
                .catch(() => {
                  throw new TxCopyError("liquidity.notice.unavailable");
                });
              if (fresh.position.owner.toLowerCase() !== account.toLowerCase())
                throw new TxCopyError("liquidity.errors.ownerChanged");
              if (!fresh.executable)
                throw new TxCopyError(`liquidity.status.${fresh.reason ?? fresh.position.status}`);
              return sdk.vault.withdrawDeposit(poolId, selected.depositId, parsedPercent);
            });
      if (!result.ok) {
        toast.error(errorCopy(result.error));
        return;
      }
      toast.success(
        t(action === "deposit" ? "liquidity.toast.deposited" : "liquidity.toast.withdrawn")
      );
      if (action === "deposit") setAmount("");
      await refresh();
    } catch (error) {
      toast.error(thrownErrorMessage(t, error, "liquidity.toast.failed"));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const assets = parseDepositAmount(amount, decimals);
  const balance = wallet.error ? undefined : wallet.data;
  return {
    release,
    chainId,
    readOnly,
    connected: Boolean(sdk?.account),
    wrongNetwork: Boolean(wrongNetwork),
    switchNetwork,
    pools: contexts.map((item) => ({
      key: keyOf(item),
      poolId: item.poolId,
      symbol: item.asset.symbol
    })),
    poolKey,
    selectPool: (key: string) => setSelection({ scope, key }),
    asset: context?.asset,
    decimals,
    symbol,
    /** Another pool holds the same asset, so the bet index cannot tell this pool's bets apart. */
    sharesAsset:
      contexts.filter((item) => item.asset.address === context?.asset.address).length > 1,
    snapshot,
    snapshotLoading: snapshotQuery.isLoading,
    snapshotFailed: Boolean(snapshotQuery.error),
    mode,
    setMode,
    busy,
    /** The wallet has sent the current step and it waits for a block. */
    confirming: currentFlow.journalEntry?.status === "submitted",
    writable,
    refresh: () => void refresh(),
    deposit: {
      amount,
      setAmount,
      assets,
      balance,
      block: depositBlock({
        supported: Boolean(context),
        readOnly,
        depositsEnabled,
        snapshotFailed: Boolean(snapshotQuery.error),
        snapshot,
        wrongNetwork: Boolean(wrongNetwork),
        connected: Boolean(sdk?.account),
        assets,
        balance
      }),
      submit: () => void submit("deposit")
    },
    withdraw: {
      items,
      selected,
      select: (id: bigint) => setWithdrawal({ scope: inputScope, id, percent: "100" }),
      percent,
      parsedPercent,
      setPercent,
      quote,
      quotePending: quoteQuery.isFetching,
      loading: deposits.isLoading,
      failed: Boolean(deposits.error || quoteQuery.error || snapshotQuery.error),
      hasMore: Boolean(deposits.hasNextPage),
      loadingMore: deposits.isFetchingNextPage,
      loadMore: () => void deposits.fetchNextPage(),
      submit: () => void submit("withdraw")
    },
    ledger
  };
}

export type LiquidityPool = ReturnType<typeof useLiquidityPool>;
