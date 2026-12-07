"use client";

import { useQuery } from "@tanstack/react-query";

import type { KeeperHealthSnapshot } from "../../server/ops/keeper-health";
import { useRelease } from "../../ssot/release/release-provider";

/** The keeper's own report on the active chain, which it writes every few seconds. */
export function useKeeperHealth() {
  const { chainId } = useRelease();
  return useQuery({
    queryKey: ["keeper-health", chainId],
    queryFn: async () => {
      const response = await fetch(`/ops/casino-keeper-health.json?chainId=${chainId}`, {
        headers: { accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      return (await response.json()) as KeeperHealthSnapshot;
    },
    refetchInterval: 15_000,
    retry: 1
  });
}
