"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { getPoolAssetContext } from "../../ssot/release/pool-asset";
import { useSendTx } from "../tx/use-send-tx";
import { CLAIM_REFETCH_MS, PLAYER_PAYABLE_KEY } from "./use-player-payable";

export const REWARDS_KEY = ["ssot", "rewards"] as const;
const FEE_REFUND_KEY = ["ssot", "feeRefund"] as const;
/** A balance read from the chain. A failed read is never zero. */
export type ClaimAmount = { value?: bigint; failed: boolean };

export type PoolClaims = {
  poolId: number;
  symbol: string;
  decimals: number;
  payable: ClaimAmount;
  /** Rewards claimable now. */
  rewards: ClaimAmount;
  /** Rewards that become claimable little by little, and the part that already can. */
  vesting?: bigint;
  releasable?: bigint;
  /** Rewards from players who have not bet enough yet. */
  locked?: bigint;
};

/**
 * What the connected wallet can claim: from every pool of the release, stopped ones too, and the
 * randomness fees owed back in ETH. The Claims page and the portfolio's summary read the same.
 */
export function useClaims() {
  const { release, chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  const account = sdk?.account;
  const pools = React.useMemo(
    () =>
      (release?.pools ?? []).map((pool) => {
        const asset = release ? getPoolAssetContext(release, pool)?.asset : undefined;
        return {
          poolId: pool.poolId,
          symbol: pool.symbol ?? asset?.symbol ?? "",
          decimals: pool.decimals ?? asset?.decimals ?? 18
        };
      }),
    [release]
  );
  const enabled = Boolean(sdk && account && sdk.release.chainId === chainId);
  const owner = account?.toLowerCase();
  const payables = useQueries({
    queries: pools.map((pool) => ({
      queryKey: [...PLAYER_PAYABLE_KEY, chainId, pool.poolId, owner],
      enabled,
      queryFn: () => sdk!.bank.getPlayerPayable(pool.poolId, account!),
      refetchInterval: CLAIM_REFETCH_MS
    }))
  });
  const rewards = useQueries({
    queries: pools.map((pool) => ({
      queryKey: [...REWARDS_KEY, chainId, pool.poolId, owner],
      enabled,
      queryFn: () => sdk!.bank.getXPBuckets(pool.poolId, account!),
      refetchInterval: CLAIM_REFETCH_MS
    }))
  });
  const feeRefund = useQuery({
    queryKey: [...FEE_REFUND_KEY, chainId, owner],
    enabled,
    queryFn: () => sdk!.vrfHub.getRefundCredit(account!),
    refetchInterval: CLAIM_REFETCH_MS
  });

  const amount = (query: { data?: bigint; error: unknown }): ClaimAmount =>
    query.error ? { failed: true } : { value: query.data, failed: false };
  const poolClaims: PoolClaims[] = pools.map((pool, index) => {
    const payable = payables[index]!;
    const reward = rewards[index]!;
    const buckets = reward.error ? undefined : reward.data;
    return {
      ...pool,
      payable: amount(payable),
      rewards: amount({ data: buckets?.accrued, error: reward.error }),
      vesting: buckets?.holdback,
      releasable: buckets?.holdbackReleasable,
      locked: buckets?.locked
    };
  });
  const fee = amount(feeRefund);
  const amounts = [...poolClaims.flatMap((pool) => [pool.payable, pool.rewards]), fee];
  return {
    account,
    pools: poolClaims,
    fee,
    /** Something can be claimed now. */
    any: amounts.some((item) => (item.value ?? 0n) > 0n),
    /** Every balance was read. */
    complete: amounts.every((item) => item.value != null),
    failed: amounts.some((item) => item.failed)
  };
}

export type Claims = ReturnType<typeof useClaims>;

/** The claims a wallet makes for itself: rewards, vested rewards and the randomness fee refund. */
export function useClaimActions() {
  const t = useTranslations("portfolio.claims.toast");
  const { chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  const queryClient = useQueryClient();
  const { send, sending } = useSendTx();
  const refresh = (key: readonly string[]) =>
    queryClient.invalidateQueries({ queryKey: [...key, chainId] });
  return {
    sending,
    claimRewards: async (poolId: number, amount: bigint, amountLabel: string) => {
      const account = sdk?.account;
      if (!sdk || !account) return;
      await send(
        () => sdk.bank.claimXPAccrued(poolId, amount, account),
        () => t("claimed", { amount: amountLabel })
      );
      await refresh(REWARDS_KEY);
    },
    releaseRewards: async (poolId: number) => {
      const account = sdk?.account;
      if (!sdk || !account) return;
      await send(
        () => sdk.bank.syncXPHoldback(poolId, account),
        () => t("released")
      );
      await refresh(REWARDS_KEY);
    },
    claimFeeRefund: async (amountLabel: string) => {
      if (!sdk?.account) return;
      await send(
        () => sdk.vrfHub.claimRefundCredit(),
        () => t("claimed", { amount: amountLabel })
      );
      await refresh(FEE_REFUND_KEY);
    }
  };
}
