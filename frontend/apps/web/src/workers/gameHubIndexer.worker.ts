/*
 * Runs the SSOT GameHub indexer off the main thread, into the Dexie database the page reads. It
 * starts on its one message and runs until the page terminates it.
 */

import { createPublicClient, http } from "viem";
import { createGameHubIndexer, GAME_HUB_INDEXER_DEFAULTS, getSSOTDb } from "@ssot/ssot/indexer";
import type { SSOTRelease } from "@ssot/ssot/release";

export type GameHubIndexerInit = { release: SSOTRelease; rpcUrl: string; dbName: string };

self.onmessage = ({ data }: MessageEvent<GameHubIndexerInit>) => {
  const { release, rpcUrl, dbName } = data;
  const publicClient = createPublicClient({
    chain: {
      id: release.chainId,
      name: `chain-${release.chainId}`,
      nativeCurrency: { name: "Native", symbol: "NATIVE", decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } }
    },
    transport: http(rpcUrl)
  });
  createGameHubIndexer({
    release,
    publicClient: publicClient as any,
    db: getSSOTDb(dbName),
    config: GAME_HUB_INDEXER_DEFAULTS
  }).start();
};
