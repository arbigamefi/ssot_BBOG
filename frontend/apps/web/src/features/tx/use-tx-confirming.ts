"use client";

import { useRelease } from "../../ssot/release/release-provider";
import { useTxJournal } from "./journal";

/**
 * Whether the wallet has sent one of the journal's `actions` since `startedAt` and its transaction
 * waits for a block. Leave `startedAt` undefined when nothing is being sent.
 */
export function useTxConfirming(actions: readonly string[], startedAt: number | undefined) {
  const { chainId } = useRelease();
  const entries = useTxJournal();
  if (!startedAt) return false;
  return entries.some(
    (entry) =>
      entry.status === "submitted" &&
      entry.createdAt >= startedAt &&
      entry.chainId === chainId &&
      actions.includes(entry.action)
  );
}
