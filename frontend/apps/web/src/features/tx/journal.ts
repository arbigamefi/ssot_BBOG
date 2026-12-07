"use client";

import * as React from "react";
import type { TxJournalEntry } from "@ssot/ssot/sdk";

/** The latest state of each transaction sent from this tab. */
let entries: readonly TxJournalEntry[] = [];
const listeners = new Set<() => void>();

export function recordTx(entry: TxJournalEntry) {
  entries = [
    ...entries.filter((item) => item.chainId !== entry.chainId || item.txHash !== entry.txHash),
    entry
  ];
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const snapshot = () => entries;

export function useTxJournal() {
  return React.useSyncExternalStore(subscribe, snapshot, snapshot);
}
