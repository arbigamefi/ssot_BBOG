"use client";

import { useQuery } from "@tanstack/react-query";

import type { HealthzSnapshot } from "../../server/healthz";
import { useRelease } from "../../ssot/release/release-provider";

/** What the status page checks (`status.checks` in every locale). */
export const CHECKS = ["keeper", "betIndex", "release"] as const;

/** The public health check of the active chain, read again every minute. */
export function useSystemStatus() {
  const { chainId } = useRelease();
  return useQuery({
    queryKey: ["healthz", chainId],
    queryFn: async () => {
      const response = await fetch(`/api/healthz?chainId=${chainId}`, {
        headers: { accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      return (await response.json()) as HealthzSnapshot;
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1
  });
}
