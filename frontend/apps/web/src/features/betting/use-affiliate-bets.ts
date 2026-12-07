"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import type { AffiliateBetsResponse } from "./responses";

/** The bets of the players this wallet referred, newest first, and their totals. */
export function useAffiliateBets({ affiliate, limit }: { affiliate?: string; limit: number }) {
  const { chainId } = useRelease();
  return useQuery({
    enabled: Boolean(affiliate),
    queryKey: ["ssot", "bets", "affiliate", { affiliate, chainId, limit }],
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), limit: String(limit) });
      const response = await fetch(`/api/bets/affiliate/${affiliate}?${params}`);
      if (!response.ok) throw new Error("affiliate bets unavailable");
      return (await response.json()) as AffiliateBetsResponse;
    },
    refetchInterval: 15_000
  });
}
