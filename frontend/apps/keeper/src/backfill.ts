import { createPublicClient, getAddress, http, type Address, type PublicClient } from "viem";
import {
  createMemoryBetIndexStore,
  createPostgresBetIndexStore,
  type BetIndexStore
} from "@ssot/bet-index";

import {
  fetchVaultProviderLedgerRows,
  type VaultProviderLedgerPool
} from "./vault-provider-ledger.js";
import { fetchGameHubLogs, GAME_HUB_INDEX_EVENTS } from "./gamehub-logs.js";
import { loadRelease } from "./env.js";
import { describeError } from "./errors.js";
import { BET_INDEX_CURSOR_SOURCE, toBetIndexEvents } from "./index-writer.js";
import { logger } from "./logger.js";
import { splitBlockRange } from "./scan.js";

type BackfillConfig = {
  chainId: number;
  gameHub: Address;
  httpRpcUrl: string;
  databaseUrl?: string;
  databaseSsl: boolean;
  dryRun: boolean;
  fromBlock: bigint;
  toBlock?: bigint;
  scanChunkBlocks: bigint;
  releasePath: string;
  vaultProviderLedgerPools: VaultProviderLedgerPool[];
};

function cleanEnvValue(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function requireEnv(env: NodeJS.ProcessEnv, key: string) {
  const value = cleanEnvValue(env[key]);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function parseBool(value: string | undefined) {
  return ["1", "true", "yes", "on"].includes(
    String(value ?? "")
      .trim()
      .toLowerCase()
  );
}

function parseBlock(value: string | undefined) {
  const valueToParse = cleanEnvValue(value);
  return valueToParse == null ? undefined : BigInt(valueToParse);
}

function parsePositiveBlock(value: string | undefined, fallback: bigint, name: string) {
  const parsed = parseBlock(value) ?? fallback;
  if (parsed <= 0n) throw new Error(`${name} must be greater than zero`);
  return parsed;
}

export function loadBackfillConfig(env: NodeJS.ProcessEnv = process.env): BackfillConfig {
  const releasePath = requireEnv(env, "KEEPER_RELEASE_PATH");
  const release = loadRelease(releasePath);
  const chainId = Number(env.KEEPER_CHAIN_ID ?? release.chainId);
  if (chainId !== release.chainId) {
    throw new Error(`KEEPER_CHAIN_ID=${chainId} does not match release chainId=${release.chainId}`);
  }

  const dryRun = parseBool(env.BET_INDEX_DRY_RUN);
  const databaseUrl = cleanEnvValue(env.BET_INDEX_DATABASE_URL);
  if (!dryRun && !databaseUrl) {
    throw new Error("BET_INDEX_DATABASE_URL is required unless BET_INDEX_DRY_RUN=true");
  }

  const releaseBlock = BigInt(release.meta?.blockNumber ?? 0);
  return {
    // Every pool of the release, so the LP ledger of a pool not yet activated is indexed too.
    vaultProviderLedgerPools: (release.pools ?? []).map((pool) => ({
      asset: getAddress(pool.asset),
      bank: getAddress(pool.bank),
      vault: getAddress(pool.vault),
      decimals: pool.decimals ?? 6,
      poolId: pool.poolId
    })),
    chainId,
    databaseSsl: parseBool(env.BET_INDEX_SSL),
    databaseUrl,
    dryRun,
    fromBlock:
      parseBlock(env.BET_INDEX_FROM_BLOCK) ?? parseBlock(env.KEEPER_START_BLOCK) ?? releaseBlock,
    gameHub: getAddress(release.contracts.gameHub),
    httpRpcUrl: requireEnv(env, "KEEPER_RPC_HTTP"),
    releasePath,
    // One eth_getLogs range, as KEEPER_SCAN_CHUNK_BLOCKS: within Infura's 10,000 blocks.
    scanChunkBlocks: parsePositiveBlock(
      env.BET_INDEX_SCAN_CHUNK_BLOCKS ?? env.KEEPER_SCAN_CHUNK_BLOCKS,
      2_000n,
      "BET_INDEX_SCAN_CHUNK_BLOCKS"
    ),
    toBlock: parseBlock(env.BET_INDEX_TO_BLOCK)
  };
}

/** The replay stops at the finalized block: the running keeper indexes the blocks after it, and they can reorg. */
export function resolveBackfillRange({
  fromBlock,
  finalizedBlock,
  toBlock
}: {
  fromBlock: bigint;
  finalizedBlock: bigint;
  toBlock?: bigint;
}) {
  const resolvedToBlock = toBlock == null || toBlock > finalizedBlock ? finalizedBlock : toBlock;
  if (resolvedToBlock < fromBlock) {
    throw new Error(
      `BET_INDEX_TO_BLOCK (${resolvedToBlock}) is before BET_INDEX_FROM_BLOCK (${fromBlock})`
    );
  }
  return { fromBlock, toBlock: resolvedToBlock };
}

export async function runBetIndexBackfill({
  client,
  config,
  store
}: {
  client?: PublicClient;
  config: BackfillConfig;
  store?: BetIndexStore;
}) {
  const publicClient =
    client ??
    createPublicClient({
      transport: http(config.httpRpcUrl)
    });
  const indexStore =
    store ??
    (config.dryRun
      ? createMemoryBetIndexStore()
      : createPostgresBetIndexStore({
          connectionString: config.databaseUrl as string,
          ssl: config.databaseSsl
        }));

  try {
    await indexStore.initializeSchema();
    const finalized = await publicClient.getBlock({ blockTag: "finalized" });
    if (finalized.number == null)
      throw new Error("The backfill requires a numbered finalized block");
    const range = resolveBackfillRange({
      fromBlock: config.fromBlock,
      finalizedBlock: finalized.number,
      toBlock: config.toBlock
    });

    let eventCount = 0;
    let rowCount = 0;
    let vaultProviderLedgerRowCount = 0;
    for (const chunk of splitBlockRange({
      fromBlock: range.fromBlock,
      toBlock: range.toBlock,
      chunkSize: config.scanChunkBlocks
    })) {
      const logsByEvent = await fetchGameHubLogs(
        publicClient,
        config.gameHub,
        GAME_HUB_INDEX_EVENTS,
        chunk
      );
      for (const eventName of GAME_HUB_INDEX_EVENTS) {
        const events = await toBetIndexEvents(
          publicClient,
          config,
          eventName,
          logsByEvent.get(eventName) ?? []
        );
        eventCount += events.length;
        rowCount += (await indexStore.writeGameHubEvents(events)).length;
      }
      const rowsByPool = await fetchVaultProviderLedgerRows({
        chainId: config.chainId,
        pools: config.vaultProviderLedgerPools,
        publicClient,
        range: chunk
      });
      for (const { pool, rows } of rowsByPool) {
        vaultProviderLedgerRowCount += (
          await indexStore.replaceVaultProviderLedgerRange({
            chainId: config.chainId,
            vault: pool.vault,
            ...chunk,
            rows
          })
        ).length;
      }
      await indexStore.setCursor({
        blockNumber: chunk.toBlock,
        chainId: config.chainId,
        cursorKey: config.gameHub,
        source: BET_INDEX_CURSOR_SOURCE
      });
    }

    const recent = await indexStore.getRecentBets({
      chainId: config.chainId,
      gameHub: config.gameHub,
      limit: 5
    });
    return {
      chainId: config.chainId,
      dryRun: config.dryRun,
      eventCount,
      vaultProviderLedgerRowCount,
      fromBlock: range.fromBlock.toString(),
      gameHub: config.gameHub,
      recent,
      rowCount,
      toBlock: range.toBlock.toString()
    };
  } finally {
    await indexStore.close?.();
  }
}

async function main() {
  const config = loadBackfillConfig();
  logger.info("casino.keeper.bet_index_backfill_starting", {
    chainId: config.chainId,
    dryRun: config.dryRun,
    fromBlock: config.fromBlock.toString(),
    gameHub: config.gameHub,
    releasePath: config.releasePath,
    scanChunkBlocks: config.scanChunkBlocks.toString(),
    toBlock: config.toBlock?.toString()
  });
  const result = await runBetIndexBackfill({ config });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1]?.endsWith("backfill.js")) {
  main().catch((error) => {
    logger.error("casino.keeper.bet_index_backfill_failed", { error: describeError(error) });
    process.exit(1);
  });
}
