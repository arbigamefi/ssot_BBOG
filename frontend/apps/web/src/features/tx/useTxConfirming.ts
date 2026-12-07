"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTRuntime } from "../../ssot/runtime";

/**
 * Whether the wallet has sent one of the journal's `actions` since `startedAt` and its transaction
 * waits for a block. Leave `startedAt` undefined when nothing is being sent.
 */
export function useTxConfirming(actions: readonly string[], startedAt: number | undefined) {
  const { db } = useSSOTRuntime();
  const { chainId } = useRelease();
  const { data } = useQuery({
    queryKey: ["ssot", "txConfirming", chainId, actions.join(","), startedAt],
    enabled: Boolean(db && startedAt),
    queryFn: async () => {
      const rows = await db!.txJournal.where("createdAt").aboveOrEqual(startedAt!).toArray();
      return rows
        .filter((row) => row.chainId === chainId && actions.includes(row.action))
        .some((row) => row.status === "submitted");
    },
    refetchInterval: 1_000
  });
  return Boolean(startedAt && data);
}
