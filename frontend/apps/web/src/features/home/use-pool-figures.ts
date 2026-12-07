"use client";

import { useQuery } from "@tanstack/react-query";

import { splitAmount } from "../../lib/amount";
import { useRelease } from "../../ssot/release/release-provider";
import type { PoolFigures } from "./home-sections";
import { fetchPoolOverview, sumByAsset } from "./pool-overview";

/** Each asset's house pool. The assets come from the release; a figure that cannot be read is left out. */
export function usePoolFigures(): PoolFigures[] {
  const { chainId, release } = useRelease();
  const overview = useQuery({
    queryKey: ["ssot", "landing", "asset-overview", chainId, release?.releaseDigest],
    enabled: Boolean(release),
    queryFn: () => fetchPoolOverview(chainId, release!.releaseDigest),
    retry: 1
  });
  // After a failed refresh the cached balances are no longer current.
  if (!overview.data || overview.isError)
    return (release?.assets ?? []).map(({ symbol }) => ({ symbol }));
  return sumByAsset(overview.data).map(
    ({ symbol, decimals, lpCapital, lockedCapital, turnover }) => {
      // Balances carry no sign; only a net result does.
      const cut = (value: bigint) => ({
        ...splitAmount(value, decimals, Math.min(2, decimals)),
        sign: "" as const
      });
      return {
        symbol,
        pool: cut(lpCapital),
        free: cut(lpCapital > lockedCapital ? lpCapital - lockedCapital : 0n),
        turnover: cut(turnover)
      };
    }
  );
}
