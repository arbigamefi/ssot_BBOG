"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address } from "@ssot/ssot/sdk";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { getDefaultCasinoPoolAssetContext } from "../../ssot/release/pool-asset";
import { REWARDS_KEY } from "../portfolio/use-claims";
import { isZeroAddress } from "../referral/referral-link";
import { useReferralAffiliate } from "../referral/use-referral-affiliate";
import { useSendTx } from "../tx/use-send-tx";

const LOCKED_KEY = ["ssot", "lockedRewards"] as const;
const REFERRER_KEY = ["ssot", "referrer"] as const;
/** The rates change only through governance. */
const TERMS_STALE_MS = 5 * 60_000;

/** ReferralRegistry refuses a self-referral, a second binding and a cycle alike (InvalidConfig). */
const REFERRAL_ERROR_COPY: Readonly<Record<string, string>> = {
  INVALID_CONFIG: "rewards.slip.rejected",
  ZERO_ADDRESS: "rewards.slip.rejected"
};

/** The rates a bet placed now would pay, and when a pool's rewards become claimable. */
export function useRewardTerms(poolId?: number) {
  const { chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  return useQuery({
    queryKey: ["ssot", "rewardTerms", chainId, poolId],
    enabled: Boolean(sdk && poolId != null && sdk.release.chainId === chainId),
    staleTime: TERMS_STALE_MS,
    queryFn: async () => {
      const [rates, rules] = await Promise.all([
        sdk!.referral.getRates(),
        sdk!.bank.getRewardRules(poolId!)
      ]);
      return { ...rates, ...rules };
    }
  });
}

/** The pool the games use: the asset the page's examples are written in. */
export function useRewardPool() {
  const { release } = useRelease();
  return React.useMemo(() => {
    const context = release ? getDefaultCasinoPoolAssetContext(release) : null;
    return context
      ? {
          poolId: context.poolId,
          symbol: context.asset.symbol,
          decimals: context.asset.decimals
        }
      : undefined;
  }, [release]);
}

/** Who referred this wallet, and whose link it, or a visitor without one, came through while nobody has. */
export function useReferrer() {
  const t = useTranslations("rewards.slip");
  const { chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  const account = sdk?.account;
  const queryClient = useQueryClient();
  const { send, sending } = useSendTx();
  const invited = useReferralAffiliate({ account, referrer: useSearchParams().get("ref") });
  const query = useQuery({
    queryKey: [...REFERRER_KEY, chainId, account?.toLowerCase()],
    enabled: Boolean(sdk && account && sdk.release.chainId === chainId),
    queryFn: () => sdk!.referral.referrerOf(account!)
  });
  const known = query.error ? undefined : query.data;
  const referrer = known && !isZeroAddress(known) ? known : undefined;
  return {
    referrer,
    /** The chain says that this wallet has none. */
    none: Boolean(known && isZeroAddress(known)),
    failed: Boolean(query.error),
    invited: !account || (known && isZeroAddress(known)) ? invited : undefined,
    sending,
    bind: async () => {
      if (!sdk || !invited) return;
      await send(
        () => sdk.referral.bind(invited),
        () => t("bound"),
        REFERRAL_ERROR_COPY
      );
      await queryClient.invalidateQueries({ queryKey: [...REFERRER_KEY, chainId] });
    }
  };
}

/** The wallet's locked rewards by the player they came from, and the way to unlock them. */
export function useLockedRewards(poolId: number, players: readonly Address[], locked: bigint) {
  const t = useTranslations("rewards.earned.players");
  const { chainId } = useRelease();
  const { sdk } = useSSOTSDK();
  const account = sdk?.account;
  const queryClient = useQueryClient();
  const { send, sending } = useSendTx();
  const query = useQuery({
    queryKey: [...LOCKED_KEY, chainId, poolId, account?.toLowerCase(), players, String(locked)],
    enabled: Boolean(
      sdk && account && sdk.release.chainId === chainId && locked > 0n && players.length > 0
    ),
    queryFn: () => sdk!.bank.getLockedRewards(poolId, account!, players)
  });
  return {
    rows: query.error ? [] : (query.data ?? []).filter((row) => row.locked > 0n),
    loading: query.isLoading,
    failed: Boolean(query.error),
    sending,
    unlock: async (player: Address, amount: string) => {
      if (!sdk || !account) return;
      await send(
        () => sdk.bank.unlockXPLocked(poolId, account, player),
        () => t("unlocked", { amount })
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...LOCKED_KEY, chainId] }),
        queryClient.invalidateQueries({ queryKey: [...REWARDS_KEY, chainId] })
      ]);
    }
  };
}
