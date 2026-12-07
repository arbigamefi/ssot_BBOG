"use client";

import * as React from "react";
import { createDexieJournalSink, getReleaseScopedSSOTDb } from "@ssot/ssot/indexer";
import { useChainId, useConfig } from "wagmi";

import { useRelease } from "../ssot/release/ReleaseProvider";
import { SSOTRuntimeContext } from "../ssot/runtime";
import type { GameHubIndexerInit } from "../workers/gameHubIndexer.worker";

export function SSOTRuntimeProvider({ children }: { children: React.ReactNode }) {
  const connectedChainId = useChainId();
  const { chains } = useConfig();
  const { release, releaseReadOnly, chainId } = useRelease();
  const releaseChainId = release?.chainId ?? chainId ?? connectedChainId;

  // Isolate replayable facts by chain and current release identity.
  const db = React.useMemo(
    () => (release ? getReleaseScopedSSOTDb(release) : undefined),
    [release]
  );

  const rpcUrls = chains.find((chain) => chain.id === releaseChainId)?.rpcUrls;
  const rpcUrl = rpcUrls?.default?.http?.[0] ?? rpcUrls?.public?.http?.[0];

  React.useEffect(() => {
    if (!release || !db || releaseReadOnly || !rpcUrl) return;
    let worker: Worker;
    try {
      // Next/Webpack 5 worker pattern
      worker = new Worker(new URL("../workers/gameHubIndexer.worker.ts", import.meta.url), {
        type: "module"
      });
    } catch {
      // A browser that refuses workers reads its bets from the server and the chain alone.
      return;
    }
    worker.postMessage({ release, rpcUrl, dbName: db.name } satisfies GameHubIndexerInit);
    return () => worker.terminate();
  }, [release, releaseReadOnly, db, rpcUrl]);

  const value = React.useMemo(
    () => ({ db, journal: db ? createDexieJournalSink(db) : undefined }),
    [db]
  );

  return <SSOTRuntimeContext.Provider value={value}>{children}</SSOTRuntimeContext.Provider>;
}
