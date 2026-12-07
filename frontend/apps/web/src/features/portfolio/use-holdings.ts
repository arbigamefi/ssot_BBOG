"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { getPoolAssetContext } from "../../ssot/release/pool-asset";

export type Holding = {
  asset: string;
  symbol: string;
  decimals: number;
  wallet: bigint;
  /** Deposit NFTs' current worth in every pool of the asset; unknown while a wallet's list is incomplete. */
  deposited?: bigint;
  deposits: bigint;
};

/** Per asset: what the connected wallet holds, and what its deposit NFTs are worth now. */
export function useHoldings() {
  const { release } = useRelease();
  const { sdk } = useSSOTSDK();
  const account = sdk?.account;
  return useQuery({
    queryKey: ["ssot", "portfolio", "holdings", release?.releaseDigest, account],
    enabled: Boolean(release && sdk && account),
    queryFn: async (): Promise<Holding[]> => {
      const holdings = new Map<string, Holding>();
      for (const pool of release!.pools) {
        const context = getPoolAssetContext(release!, pool);
        if (!context?.bank || !pool.vault) continue;
        const { address, symbol, decimals } = context.asset;
        const key = address.toLowerCase();
        const [wallet, page] = await Promise.all([
          holdings.get(key)?.wallet ?? sdk!.bank.getAssetBalance(address, account!),
          sdk!.vault.getDeposits(pool.poolId, account!, { limit: 25 })
        ]);
        const worth = page.complete
          ? page.items.reduce((sum, item) => sum + item.assets, 0n)
          : undefined;
        const before = holdings.get(key);
        const deposited = before ? before.deposited : 0n;
        holdings.set(key, {
          asset: key,
          symbol,
          decimals,
          wallet,
          deposited: deposited == null || worth == null ? undefined : deposited + worth,
          deposits: (before?.deposits ?? 0n) + page.nftCount
        });
      }
      return [...holdings.values()];
    },
    // Balances move when the viewer acts or a bet settles; a fast poll only burns provider quota.
    refetchInterval: 15_000
  });
}
