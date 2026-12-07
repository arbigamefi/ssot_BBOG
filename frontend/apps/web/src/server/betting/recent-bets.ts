import {
  createPublicClient,
  decodeEventLog,
  getAddress,
  http,
  type AbiEvent,
  type Address,
  type Hex,
  type PublicClient
} from "viem";
import { getContractAbis } from "@ssot/ssot/abis";
import { getCasinoFinancials } from "@ssot/bet-index/financials";
import { readSettledBetRefund } from "@ssot/bet-index/terminal-refund";
import { decodeHouseEdgeLog } from "@ssot/bet-index/house-edge";
import { extractPlayerPaymentProof, type PlayerPaymentProof } from "@ssot/bet-index/player-payment";
import { createPostgresBetIndexStore, type BetIndexStore } from "@ssot/bet-index";
import { applyGameHubEventToBet, type BetRow, type GameHubEventName } from "@ssot/ssot/indexer";
import { loadEmbeddedRelease, type SSOTRelease } from "@ssot/ssot/release";

import { isTerminalBetState, TERMINAL_GAMEHUB_EVENTS } from "../../features/betting/bet-state";
import type {
  AffiliateBetsResponse,
  BetReceiptResponse,
  PlayerBetsResponse,
  RecentBetsResponse
} from "../../features/betting/recent-bets";
import { lastBlockAtOrBefore } from "../block-time";
import { resolveServerRpcUrl } from "../rpc";
import { getActiveGameHub, isSameGameHub } from "./active-game-hub";

const GAME_HUB_EVENTS: GameHubEventName[] = [
  "BetPlaced",
  "BetRandomReady",
  ...TERMINAL_GAMEHUB_EVENTS
];

const { GameHubAbi } = getContractAbis();

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const DEFAULT_PLAYER_LIMIT = 100;
const MAX_PLAYER_LIMIT = 500;
const DEFAULT_AFFILIATE_LIMIT = 100;
const MAX_AFFILIATE_LIMIT = 500;
// Without durable rows the RPC fallbacks read the blocks before the confirmed head. The windows are budgets of log
// queries; at five blocks a second they cover about as long as 200, 500 and 1,000 blocks did at one every two seconds.
const DEFAULT_WINDOW_BLOCKS = 2_000;
const DEFAULT_PLAYER_WINDOW_BLOCKS = 5_000;
const DEFAULT_AFFILIATE_WINDOW_BLOCKS = 10_000;
// A receipt reads the blocks of its bet's placement and terminal seconds; a VRF result before the terminal second is
// searched for in at most this many blocks from the placement block on.
const DEFAULT_RECEIPT_READY_SEARCH_BLOCKS = 10_000;
// The blocks ending at a second's last block that hold all of that second: five since Denim, one before.
const RECEIPT_SECOND_WINDOW_BLOCKS = 10n;
// SSOTTypes.BetState (None, Held, PendingVRF, RandomReady, Settled, Refunded, Voided) as the receipt row names it.
const CHAIN_BET_STATES: Partial<Record<number, BetRow["state"]>> = {
  1: "placed",
  2: "placed",
  3: "randomReady",
  4: "finalized",
  5: "refunded",
  6: "voided"
};
// Blocks per eth_getLogs, first and last included: Base's public RPC takes 201 (HTTP 413 above).
const DEFAULT_LOG_CHUNK_BLOCKS = 200;
const DEFAULT_LOG_CONCURRENCY = 12;
const DEFAULT_RECEIPT_LOG_CONCURRENCY = 4;
// Blocks younger than this are left out, so their logs and timestamps have reached every node.
const DEFAULT_CONFIRMATION_SECONDS = 4;
const DEFAULT_CACHE_TTL_MS = 8_000;
const DEFAULT_RECENT_RPC_TIMEOUT_MS = 4_000;
const DEFAULT_PLAYER_RPC_TIMEOUT_MS = 6_000;
const DEFAULT_RECEIPT_RPC_TIMEOUT_MS = 8_000;

type EventLogLike = {
  blockNumber?: bigint | null;
  blockTimestamp?: bigint | number | null;
  logIndex?: number | null;
  transactionHash?: Hex | null;
  args?: Record<string, unknown>;
};

type RecentBetsCacheEntry = {
  expiresAt: number;
  response: RecentBetsResponse;
};

const recentBetsCache = new Map<string, RecentBetsCacheEntry>();
let durableBetIndexStore: BetIndexStore | null | undefined;

function cleanEnvValue(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function numberEnv(name: string, fallback: number) {
  const parsed = Number(cleanEnvValue(process.env[name]));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function bigintEnv(name: string, fallback: number) {
  return BigInt(numberEnv(name, fallback));
}

function isTruthyEnv(value: string | undefined) {
  return ["1", "true", "yes", "on"].includes(
    String(value ?? "")
      .trim()
      .toLowerCase()
  );
}

function isFalseyEnv(value: string | undefined) {
  return ["0", "false", "no", "off"].includes(
    String(value ?? "")
      .trim()
      .toLowerCase()
  );
}

function shouldUseRpcFallback(name: string, durableStoreEnabled: boolean) {
  const scoped = cleanEnvValue(process.env[name]);
  const global = cleanEnvValue(process.env.BET_INDEX_RPC_FALLBACK_ENABLED);
  const value = scoped ?? global;
  if (value !== undefined) return isTruthyEnv(value);
  return !durableStoreEnabled;
}

function getDurableBetIndexStore() {
  if (durableBetIndexStore !== undefined) return durableBetIndexStore;
  const connectionString = cleanEnvValue(process.env.BET_INDEX_DATABASE_URL);
  if (!connectionString || isFalseyEnv(process.env.BET_INDEX_READ_ENABLED)) {
    durableBetIndexStore = null;
    return durableBetIndexStore;
  }
  durableBetIndexStore = createPostgresBetIndexStore({
    connectionString,
    ssl: isTruthyEnv(process.env.BET_INDEX_SSL)
  });
  return durableBetIndexStore;
}

async function tryGetBetFromDurableStore(
  store: BetIndexStore | null,
  query: { betId: string; chainId: number; gameHub: Address | null }
) {
  const { gameHub } = query;
  if (!store || !gameHub) return null;
  try {
    return await store.getBet({ ...query, gameHub });
  } catch {
    return null;
  }
}

function getEventAbi(eventName: GameHubEventName) {
  const event = GameHubAbi.find((item) => item.type === "event" && item.name === eventName);
  if (!event) throw new Error(`GameHub event ABI missing ${eventName}`);
  return event as AbiEvent;
}

function createChain(chainId: number, rpcUrl: string) {
  return {
    id: chainId,
    name: `chain-${chainId}`,
    nativeCurrency: { name: "Native", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } }
  } as const;
}

export function clampRecentBetsLimit(limit: number | undefined) {
  if (!Number.isFinite(limit) || !limit || limit <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

export function clampPlayerBetsLimit(limit: number | undefined) {
  if (!Number.isFinite(limit) || !limit || limit <= 0) return DEFAULT_PLAYER_LIMIT;
  return Math.min(MAX_PLAYER_LIMIT, Math.max(1, Math.floor(limit)));
}

export function clampAffiliateBetsLimit(limit: number | undefined) {
  if (!Number.isFinite(limit) || !limit || limit <= 0) return DEFAULT_AFFILIATE_LIMIT;
  return Math.min(MAX_AFFILIATE_LIMIT, Math.max(1, Math.floor(limit)));
}

export function normalizeGameId(gameId: string | undefined) {
  const value = cleanEnvValue(gameId);
  if (!value) return undefined;
  if (!/^0x[a-fA-F0-9]{64}$/i.test(value)) {
    throw new Error("gameId must be a 32-byte hex string.");
  }
  return `0x${value.slice(2).toLowerCase()}` as Hex;
}

export function normalizePlayerAddress(player: string | undefined) {
  const value = cleanEnvValue(player);
  if (!value) throw new Error("player address is required.");
  try {
    return getAddress(value);
  } catch {
    throw new Error("player must be a valid address.");
  }
}

export function normalizeAffiliateAddress(affiliate: string | undefined) {
  const value = cleanEnvValue(affiliate);
  if (!value) throw new Error("affiliate address is required.");
  try {
    return getAddress(value);
  } catch {
    throw new Error("affiliate must be a valid address.");
  }
}

export function normalizeOptionalGameHubAddress(gameHub: string | undefined) {
  const value = cleanEnvValue(gameHub);
  if (!value) return undefined;
  try {
    return getAddress(value);
  } catch {
    throw new Error("hub must be a valid address.");
  }
}

export function normalizeOptionalAssetAddress(asset: string | undefined) {
  const value = cleanEnvValue(asset);
  if (!value) return undefined;
  try {
    return getAddress(value);
  } catch {
    throw new Error("asset must be a valid address.");
  }
}

export function normalizeBetId(value: string | undefined) {
  const normalized = cleanEnvValue(value);
  if (!normalized) throw new Error("betId is required.");
  try {
    const parsed = BigInt(normalized);
    if (parsed < 0n) throw new Error("negative");
    return parsed.toString();
  } catch {
    throw new Error("betId must be a non-negative integer.");
  }
}

export function foldRecentBetLogs({
  chainId,
  gameHub,
  logs
}: {
  chainId: number;
  gameHub: Address;
  logs: Array<EventLogLike & { eventName: GameHubEventName }>;
}) {
  const rows = new Map<string, BetRow>();
  const sorted = [...logs].sort((a, b) => {
    const blockDelta = Number((a.blockNumber ?? 0n) - (b.blockNumber ?? 0n));
    if (blockDelta !== 0) return blockDelta;
    return Number(a.logIndex ?? 0) - Number(b.logIndex ?? 0);
  });

  for (const log of sorted) {
    if (!log.transactionHash || log.blockNumber == null) continue;
    const event = {
      args: log.args ?? {},
      blockNumber: Number(log.blockNumber),
      chainId,
      eventName: log.eventName,
      gameHub,
      logIndex: Number(log.logIndex ?? 0),
      txHash: log.transactionHash
    };
    const betId = String(event.args.positionId ?? event.args.betId ?? event.args.id ?? "0");
    const key = `${chainId}:${betId}`;
    const next = applyGameHubEventToBet(rows.get(key), event);
    const timestamp = blockTimestampMs(log.blockTimestamp);
    if (timestamp != null) {
      if (event.eventName === "BetPlaced") next.placedAt = timestamp;
      next.updatedAt = timestamp;
    }
    rows.set(key, next);
  }

  return [...rows.values()].sort((a, b) => b.updatedBlock - a.updatedBlock);
}

function blockTimestampMs(value: bigint | number | null | undefined) {
  if (typeof value === "bigint") return Number(value) * 1000;
  if (typeof value === "number" && Number.isFinite(value)) return value * 1000;
  return undefined;
}

async function loadGameHubClient({
  chainId,
  client
}: {
  chainId: number;
  client?: PublicClient;
}): Promise<{
  client: PublicClient;
  gameHub: Address;
  release: SSOTRelease;
}> {
  const releaseResult = loadEmbeddedRelease(chainId);
  if (!releaseResult.ok) throw new Error(releaseResult.error);
  const release = releaseResult.release;
  let publicClient = client;
  if (!publicClient) {
    const rpcUrl = resolveServerRpcUrl(chainId);
    if (!rpcUrl) throw new Error(`No RPC URL configured for chainId=${chainId}.`);
    publicClient = createPublicClient({
      chain: createChain(chainId, rpcUrl),
      transport: http(rpcUrl)
    });
  }

  return {
    client: publicClient,
    gameHub: getAddress(release.contracts.gameHub) as Address,
    release
  };
}

async function readLatestBlock(client: PublicClient) {
  const latest = await client.getBlock();
  if (latest.number == null) throw new Error("The latest block has no number");
  return { number: latest.number, timestamp: latest.timestamp };
}

/** `windowBlocks` back from the last block at least `confirmationSeconds` older than the latest one. */
async function resolveBlockWindow({
  client,
  release,
  windowBlocks,
  confirmationSeconds
}: {
  client: PublicClient;
  release: SSOTRelease;
  windowBlocks: bigint;
  confirmationSeconds: bigint;
}) {
  const releaseBlock = BigInt(release.meta?.blockNumber ?? 0);
  const latest = await readLatestBlock(client);
  const toBlock = await lastBlockAtOrBefore(
    client,
    latest.timestamp - confirmationSeconds,
    latest,
    releaseBlock
  );
  const windowStart = toBlock > windowBlocks ? toBlock - windowBlocks : 0n;
  return {
    fromBlock: windowStart > releaseBlock ? windowStart : releaseBlock,
    toBlock
  };
}

function getBlockChunks({
  chunkBlocks,
  fromBlock,
  toBlock
}: {
  chunkBlocks: bigint;
  fromBlock: bigint;
  toBlock: bigint;
}) {
  if (fromBlock > toBlock) return [];
  const chunks: Array<{ fromBlock: bigint; toBlock: bigint }> = [];
  const safeChunkBlocks = chunkBlocks > 0n ? chunkBlocks : BigInt(DEFAULT_LOG_CHUNK_BLOCKS);
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const end = cursor + safeChunkBlocks - 1n;
    const rangeToBlock = end < toBlock ? end : toBlock;
    chunks.push({ fromBlock: cursor, toBlock: rangeToBlock });
    cursor = rangeToBlock + 1n;
  }
  return chunks;
}

async function getGameHubLogsInChunks({
  args,
  chunkBlocks,
  concurrency,
  client,
  eventName,
  fromBlock,
  gameHub,
  toBlock
}: {
  args?: Record<string, unknown>;
  chunkBlocks: bigint;
  concurrency: number;
  client: PublicClient;
  eventName: GameHubEventName;
  fromBlock: bigint;
  gameHub: Address;
  toBlock: bigint;
}) {
  const chunks = getBlockChunks({ chunkBlocks, fromBlock, toBlock });
  const logsByChunk = await mapWithConcurrency(chunks, concurrency, async (range) => {
    const eventLogs = (await client.getLogs({
      address: gameHub,
      args,
      event: getEventAbi(eventName),
      fromBlock: range.fromBlock,
      toBlock: range.toBlock
    } as Parameters<PublicClient["getLogs"]>[0])) as EventLogLike[];
    return eventLogs;
  });
  const logs = logsByChunk.flat();
  if (eventName !== "BetFinalized") return logs;
  // Share one concurrency bound across the terminal reads, independent of chunks.
  return mapWithConcurrency(logs, concurrency, async (log) => {
    try {
      const logArgs = log.args ?? {};
      const refundAmount = await readSettledBetRefund({
        client,
        gameHub,
        betId: BigInt(String(logArgs.positionId ?? logArgs.betId)),
        args: logArgs
      });
      return { ...log, args: { ...logArgs, refundAmount } };
    } catch {
      // Preserve lifecycle facts; missing refund remains unknown to financial views.
      return log;
    }
  });
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
) {
  const safeConcurrency = Math.max(1, Math.floor(concurrency));
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]!);
    }
  }

  const workerCount = Math.min(safeConcurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error("RPC fallback timed out.")), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function queryRecentBets({
  chainId,
  gameId,
  limit,
  client,
  now = () => Date.now()
}: {
  chainId: number;
  gameId?: Hex;
  limit?: number;
  client?: PublicClient;
  now?: () => number;
}): Promise<RecentBetsResponse> {
  const normalizedLimit = clampRecentBetsLimit(limit);
  const normalizedGameId = normalizeGameId(gameId);
  const cacheTtlMs = numberEnv("RECENT_BETS_CACHE_TTL_MS", DEFAULT_CACHE_TTL_MS);
  const windowBlocks = bigintEnv("RECENT_BETS_WINDOW_BLOCKS", DEFAULT_WINDOW_BLOCKS);
  const confirmationSeconds = bigintEnv(
    "RECENT_BETS_CONFIRMATION_SECONDS",
    DEFAULT_CONFIRMATION_SECONDS
  );
  const chunkBlocks = bigintEnv("RECENT_BETS_LOG_CHUNK_BLOCKS", DEFAULT_LOG_CHUNK_BLOCKS);
  const logConcurrency = numberEnv("RECENT_BETS_LOG_CONCURRENCY", DEFAULT_LOG_CONCURRENCY);
  const rpcTimeoutMs = numberEnv("RECENT_BETS_RPC_TIMEOUT_MS", DEFAULT_RECENT_RPC_TIMEOUT_MS);
  const cacheKey = [
    chainId,
    normalizedGameId ?? "*",
    normalizedLimit,
    windowBlocks,
    confirmationSeconds,
    chunkBlocks,
    logConcurrency,
    rpcTimeoutMs
  ].join(":");
  const cached = recentBetsCache.get(cacheKey);
  if (cached && cached.expiresAt > now()) {
    return { ...cached.response, cached: true };
  }

  const durableStoreEnabled = Boolean(getDurableBetIndexStore());
  const durableRows = await queryDurableRecentBets({
    chainId,
    gameId: normalizedGameId,
    limit: normalizedLimit
  });
  if (durableRows.length > 0) {
    const generatedAt = now();
    const response = responseFromRows({
      cached: false,
      chainId,
      generatedAt,
      rows: durableRows,
      source: "postgres"
    });
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
  if (!shouldUseRpcFallback("RECENT_BETS_RPC_FALLBACK_ENABLED", durableStoreEnabled)) {
    const response = emptyRecentBetsResponse({
      chainId,
      generatedAt: now(),
      source: "postgres"
    });
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }

  try {
    const response = await withTimeout(
      (async () => {
        const loaded = await loadGameHubClient({ chainId, client });
        const { fromBlock, toBlock } = await resolveBlockWindow({
          client: loaded.client,
          confirmationSeconds,
          release: loaded.release,
          windowBlocks
        });
        if (fromBlock > toBlock) {
          return emptyRecentBetsResponse({
            chainId,
            generatedAt: now(),
            source: "rpc-window"
          });
        }
        const gameHub = loaded.gameHub;
        const logs: Array<EventLogLike & { eventName: GameHubEventName }> = [];

        for (const eventName of GAME_HUB_EVENTS) {
          const eventLogs = await getGameHubLogsInChunks({
            chunkBlocks,
            concurrency: logConcurrency,
            client: loaded.client,
            eventName,
            fromBlock,
            gameHub,
            toBlock
          });
          logs.push(...eventLogs.map((log) => ({ ...log, eventName })));
        }

        let rows = foldRecentBetLogs({ chainId, gameHub, logs });
        if (normalizedGameId) {
          rows = rows.filter((row) => row.gameId?.toLowerCase() === normalizedGameId);
        }

        const generatedAt = now();
        const response: RecentBetsResponse = {
          schemaVersion: 1,
          cached: false,
          chainId,
          fromBlock: Number(fromBlock),
          generatedAt,
          rows: rows.slice(0, normalizedLimit),
          source: "rpc-window",
          toBlock: Number(toBlock)
        };
        return response;
      })(),
      rpcTimeoutMs
    );
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  } catch {
    const response = emptyRecentBetsResponse({
      chainId,
      generatedAt: now(),
      source: "rpc-window"
    });
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
}

export async function queryBetReceipt({
  betId,
  chainId,
  client,
  gameHub,
  now = () => Date.now()
}: {
  betId: string;
  chainId: number;
  client?: PublicClient;
  /** The GameHub that issued the bet; the active release's when omitted. */
  gameHub?: Address;
  now?: () => number;
}): Promise<BetReceiptResponse> {
  const normalizedBetId = normalizeBetId(betId);
  const store = getDurableBetIndexStore();
  const activeGameHub = getActiveGameHub(chainId);
  const receiptGameHub = gameHub ?? activeGameHub;
  // The chain fallbacks read the active release's hub; an earlier hub's receipt is index-only.
  const onActiveGameHub = Boolean(
    activeGameHub && receiptGameHub && isSameGameHub(activeGameHub, receiptGameHub)
  );
  let row = await tryGetBetFromDurableStore(store, {
    betId: normalizedBetId,
    chainId,
    gameHub: receiptGameHub
  });
  let enriched = false;
  let payment: PlayerPaymentProof | undefined;
  if (
    row &&
    isTerminalBetState(row.state) &&
    onActiveGameHub &&
    shouldUseRpcFallback("BET_RECEIPT_RPC_FALLBACK_ENABLED", false)
  ) {
    const terminalTxHash = row.terminalTxHash ?? row.finalizedTxHash ?? row.lastTxHash;
    const proven = await withTimeout(
      queryBetReceiptTerminalTxFallback({
        betId: normalizedBetId,
        chainId,
        client,
        now,
        timestampMode: "block",
        terminalTxHash
      }),
      numberEnv("BET_RECEIPT_RPC_TIMEOUT_MS", DEFAULT_RECEIPT_RPC_TIMEOUT_MS)
    ).catch(() => null);
    if (proven) {
      row = { ...row, ...proven.row };
      payment = proven.payment;
      enriched = true;
    }
  }
  if (row) {
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row,
      payment,
      source: enriched ? "rpc-window" : "postgres"
    };
  }

  if (onActiveGameHub && shouldUseRpcFallback("BET_RECEIPT_RPC_FALLBACK_ENABLED", false)) {
    const fallback = await queryBetReceiptRpcFallback({
      betId: normalizedBetId,
      chainId,
      client
    });
    const found = fallback === "missing" ? null : fallback;
    let fallbackRow = found?.row ?? null;
    if (fallbackRow && !found?.incomplete && isTerminalBetState(fallbackRow.state)) {
      const proof = await withTimeout(
        queryBetReceiptTerminalTxFallback({
          betId: normalizedBetId,
          chainId,
          client,
          now,
          timestampMode: "block",
          terminalTxHash:
            fallbackRow.terminalTxHash ??
            fallbackRow.finalizedTxHash ??
            fallbackRow.refundedTxHash ??
            fallbackRow.voidedTxHash ??
            fallbackRow.lastTxHash
        }),
        numberEnv("BET_RECEIPT_RPC_TIMEOUT_MS", DEFAULT_RECEIPT_RPC_TIMEOUT_MS)
      ).catch(() => null);
      if (proof) {
        fallbackRow = { ...fallbackRow, ...proof.row };
        payment = proof.payment;
      }
    }
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row: fallbackRow,
      payment,
      source: "rpc-window",
      ...(found?.incomplete ? { incomplete: true } : {}),
      ...(fallback === "missing" ? { missing: true } : {})
    };
  }

  return {
    schemaVersion: 1,
    betId: normalizedBetId,
    cached: false,
    chainId,
    generatedAt: now(),
    row: null,
    source: store ? "postgres" : "rpc-window"
  };
}

export async function materializeBetReceipt({
  betId,
  chainId,
  client,
  terminalTxHash,
  now = () => Date.now()
}: {
  betId: string;
  chainId: number;
  client?: PublicClient;
  terminalTxHash: Hex;
  now?: () => number;
}): Promise<BetReceiptResponse> {
  const normalizedBetId = normalizeBetId(betId);
  const store = getDurableBetIndexStore();
  // Hydration proves a terminal transaction of the active release's hub.
  const existing = await tryGetBetFromDurableStore(store, {
    betId: normalizedBetId,
    chainId,
    gameHub: getActiveGameHub(chainId)
  });
  if (existing && getCasinoFinancials(existing)) {
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row: existing,
      source: "postgres"
    };
  }

  const proof = await queryBetReceiptTerminalTxFallback({
    betId: normalizedBetId,
    chainId,
    client,
    now,
    timestampMode: "block",
    terminalTxHash
  });

  if (!proof) {
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row: null,
      source: store ? "postgres" : "rpc-window"
    };
  }

  const { houseEdgeEvent, row, payment } = proof;
  if (!store) {
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row,
      payment,
      source: "rpc-window"
    };
  }

  try {
    await store.writeBetRows([row]);
    // The index reads a bet's allocation from its event, so the receipt stores the event itself.
    if (houseEdgeEvent) await store.writeGameHubEvents([houseEdgeEvent]);
  } catch {
    return {
      schemaVersion: 1,
      betId: normalizedBetId,
      cached: false,
      chainId,
      generatedAt: now(),
      row,
      payment,
      source: "rpc-window"
    };
  }

  return {
    schemaVersion: 1,
    betId: normalizedBetId,
    cached: false,
    chainId,
    generatedAt: now(),
    payment,
    row:
      (await tryGetBetFromDurableStore(store, {
        betId: normalizedBetId,
        chainId,
        gameHub: row.gameHub
      })) ?? row,
    source: "postgres"
  };
}

async function queryBetReceiptTerminalTxFallback({
  betId,
  chainId,
  client,
  now,
  timestampMode,
  terminalTxHash
}: {
  betId: string;
  chainId: number;
  client?: PublicClient;
  now: () => number;
  timestampMode: "block" | "now";
  terminalTxHash: Hex;
}) {
  const receiptBetId = BigInt(betId);
  try {
    const loaded = await loadGameHubClient({ chainId, client });
    const [bet, txReceipt, referralPayees] = await Promise.all([
      loaded.client.readContract({
        address: loaded.gameHub,
        abi: GameHubAbi,
        functionName: "getBet",
        args: [receiptBetId]
      }) as Promise<any>,
      loaded.client.getTransactionReceipt({ hash: terminalTxHash }),
      loaded.client.readContract({
        address: loaded.gameHub,
        abi: GameHubAbi,
        functionName: "getBetReferralPayees",
        args: [receiptBetId]
      }) as Promise<readonly [Address, Address]>
    ]);
    const terminal = decodeTerminalReceiptLog({
      betId: receiptBetId,
      gameHub: loaded.gameHub,
      logs: txReceipt.logs
    });
    if (!terminal) return null;

    const blockTimestamp =
      timestampMode === "block" && txReceipt.blockNumber
        ? blockTimestampMs(
            (await loaded.client.getBlock({ blockNumber: txReceipt.blockNumber })).timestamp
          )
        : undefined;
    const updatedAt = blockTimestamp ?? now();
    const updatedBlock = txReceipt.blockNumber ? Number(txReceipt.blockNumber) : 0;
    const houseEdgeEvent =
      terminal.eventName === "BetFinalized"
        ? decodeHouseEdgeLog({
            betId: receiptBetId,
            blockTimestamp: updatedAt,
            chainId,
            gameHub: loaded.gameHub,
            receipt: txReceipt
          })
        : null;
    const row: BetRow & { gameHub: Address } = {
      asset: getAddress(bet.asset) as Address,
      betId,
      chainId,
      gameHub: loaded.gameHub,
      gameId: bet.gameId as Hex,
      id: `${chainId}:${loaded.gameHub.toLowerCase()}:${betId}`,
      lastEventName: terminal.eventName,
      lastTxHash: terminalTxHash,
      placedAt: numberSecondsToMs(bet.placedAt),
      refundDeadline: numberSecondsToMs(bet.refundDeadline),
      player: getAddress(bet.player) as Address,
      referrerL1: getAddress(referralPayees[0]) as Address,
      referrerL2: getAddress(referralPayees[1]) as Address,
      randomHash: bet.randomHash as Hex,
      requestId: BigInt(bet.requestId).toString(),
      stake: BigInt(bet.stake).toString(),
      state:
        terminal.eventName === "BetRefunded"
          ? "refunded"
          : terminal.eventName === "BetVoided"
            ? "voided"
            : "finalized",
      terminalTxHash,
      updatedAt,
      updatedBlock
    };
    if (terminal.eventName === "BetFinalized") {
      row.finalizedTxHash = terminalTxHash;
      row.payoutGross = bigintStringFromUnknown(terminal.args.payoutGross);
      row.payout = bigintStringFromUnknown(terminal.args.payoutNet);
      row.refundAmount = (
        await readSettledBetRefund({
          client: loaded.client,
          gameHub: loaded.gameHub,
          betId: receiptBetId,
          args: terminal.args
        })
      ).toString();
    } else if (terminal.eventName === "BetVoided") {
      // ADR-0037 §7.4: the whole stake became a player payable; nothing was paid out.
      row.voidedTxHash = terminalTxHash;
      row.refundAmount = bigintStringFromUnknown(terminal.args.stake);
      row.payout = "0";
      row.payoutGross = "0";
      if (typeof terminal.args.caller === "string")
        row.voidCaller = getAddress(terminal.args.caller) as Address;
      if (typeof terminal.args.settlementErrorPrefix === "string")
        row.voidSettlementErrorPrefix = terminal.args.settlementErrorPrefix as Hex;
    } else {
      row.refundedTxHash = terminalTxHash;
      row.refundAmount = bigintStringFromUnknown(terminal.args.refundAmount);
      row.payout = row.refundAmount;
    }
    const houseEdge = houseEdgeEvent ? houseEdgeFromEvent(houseEdgeEvent.args) : undefined;
    if (houseEdge) row.houseEdge = houseEdge;
    const amount = getCasinoFinancials(row)?.returned;
    const payment =
      amount == null
        ? undefined
        : bet.bank
          ? extractPlayerPaymentProof({
              logs: txReceipt.logs,
              bank: getAddress(bet.bank),
              asset: getAddress(bet.asset),
              player: getAddress(bet.player),
              betId: receiptBetId,
              amount
            })
          : { status: "unknown" as const, amount: amount.toString() };
    return { houseEdgeEvent, row, payment };
  } catch {
    return null;
  }
}

function houseEdgeFromEvent(args: Record<string, unknown>): BetRow["houseEdge"] {
  return {
    edge: bigintStringFromUnknown(args.edge),
    houseEdgeBps: Number(args.houseEdgeBps),
    lpRetained: bigintStringFromUnknown(args.lpRetained),
    operatorShare: bigintStringFromUnknown(args.operatorShare),
    protocolFee: bigintStringFromUnknown(args.protocolFee),
    r0: bigintStringFromUnknown(args.r0),
    r1: bigintStringFromUnknown(args.r1),
    r2: bigintStringFromUnknown(args.r2),
    usedTurnover: bigintStringFromUnknown(args.usedTurnover)
  };
}

function decodeTerminalReceiptLog({
  betId,
  gameHub,
  logs
}: {
  betId: bigint;
  gameHub: Address;
  logs: Array<{ address?: Address; data: Hex; topics: readonly Hex[] }>;
}) {
  for (const log of logs) {
    if (log.address?.toLowerCase() !== gameHub.toLowerCase()) continue;
    for (const eventName of TERMINAL_GAMEHUB_EVENTS) {
      try {
        const decoded = decodeEventLog({
          abi: GameHubAbi,
          data: log.data,
          eventName,
          topics: log.topics as [`0x${string}`, ...`0x${string}`[]]
        });
        if (decoded.eventName !== eventName) continue;
        const args = decoded.args as unknown as Record<string, unknown>;
        if (BigInt(String(args.positionId ?? args.betId ?? 0)) !== betId) continue;
        return { args, eventName };
      } catch {
        // Try the next terminal event ABI.
      }
    }
  }
  return null;
}

function numberSecondsToMs(value: unknown) {
  const numeric = Number(value ?? 0);
  return numeric > 0 ? numeric * 1000 : undefined;
}

function bigintStringFromUnknown(value: unknown) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") {
    return BigInt(value).toString();
  }
  return "0";
}

/**
 * A bet's receipt from the chain when the durable index has no row. `getBet` gives the placement and terminal
 * seconds, so only their blocks are queried, a few each however long the bet was open; a VRF result before the
 * terminal second is searched for in at most BET_RECEIPT_READY_SEARCH_BLOCKS blocks from the placement block on, its
 * own second included. When the logs found stop short of the state in storage, the row carries that state, without
 * the amounts and transactions that were not found, and `incomplete` is set: it never reads as the receipt of an
 * earlier state.
 */
async function queryBetReceiptRpcFallback({
  betId,
  chainId,
  client
}: {
  betId: string;
  chainId: number;
  client?: PublicClient;
}): Promise<{ row: BetRow; incomplete: boolean } | "missing" | null> {
  const receiptBetId = BigInt(betId);
  const readySearchBlocks = bigintEnv(
    "BET_RECEIPT_READY_SEARCH_BLOCKS",
    DEFAULT_RECEIPT_READY_SEARCH_BLOCKS
  );
  const confirmationSeconds = bigintEnv(
    "BET_RECEIPT_CONFIRMATION_SECONDS",
    DEFAULT_CONFIRMATION_SECONDS
  );
  const chunkBlocks = bigintEnv("BET_RECEIPT_LOG_CHUNK_BLOCKS", DEFAULT_LOG_CHUNK_BLOCKS);
  const logConcurrency = numberEnv("BET_RECEIPT_LOG_CONCURRENCY", DEFAULT_RECEIPT_LOG_CONCURRENCY);
  const rpcTimeoutMs = numberEnv("BET_RECEIPT_RPC_TIMEOUT_MS", DEFAULT_RECEIPT_RPC_TIMEOUT_MS);

  return withTimeout(
    (async () => {
      const loaded = await loadGameHubClient({ chainId, client });
      const releaseBlock = BigInt(loaded.release.meta?.blockNumber ?? 0);
      const bet = (await loaded.client
        .readContract({
          address: loaded.gameHub,
          abi: GameHubAbi,
          functionName: "getBet",
          args: [receiptBetId]
        })
        .catch((error: unknown) => {
          if (/\bBetNotFound\b/.test(error instanceof Error ? error.message : "")) return undefined;
          throw error;
        })) as
        | { placedAt?: bigint | number; resolvedAt?: bigint | number; state?: bigint | number }
        | undefined;
      const placedAt = BigInt(bet?.placedAt ?? 0);
      if (placedAt === 0n) return "missing";
      const resolvedAt = BigInt(bet?.resolvedAt ?? 0);
      const chainState = CHAIN_BET_STATES[Number(bet?.state ?? 0)];
      const latest = await readLatestBlock(loaded.client);
      const logsIn = async (
        eventNames: readonly GameHubEventName[],
        fromBlock: bigint,
        toBlock: bigint
      ) => {
        const found: Array<EventLogLike & { eventName: GameHubEventName }> = [];
        for (const eventName of eventNames) {
          const eventLogs = await getGameHubLogsInChunks({
            args: { positionId: receiptBetId },
            chunkBlocks,
            concurrency: logConcurrency,
            client: loaded.client,
            eventName,
            fromBlock,
            gameHub: loaded.gameHub,
            toBlock
          });
          found.push(...eventLogs.map((log) => ({ ...log, eventName })));
        }
        return found;
      };
      const secondWindow = async (second: bigint) => {
        const toBlock = await lastBlockAtOrBefore(loaded.client, second, latest, releaseBlock);
        const start = toBlock - RECEIPT_SECOND_WINDOW_BLOCKS + 1n;
        return { fromBlock: start > releaseBlock ? start : releaseBlock, toBlock };
      };

      // The two seconds are located concurrently: each search is a few sequential block reads.
      const [placement, terminal] = await Promise.all([
        secondWindow(placedAt),
        resolvedAt > 0n ? secondWindow(resolvedAt) : undefined
      ]);
      const logs = await logsIn(["BetPlaced"], placement.fromBlock, placement.toBlock);
      if (logs.length === 0) return null;
      const placedBlock = logs[0]?.blockNumber ?? placement.fromBlock;
      let readyFound = false;
      let terminalFrom: bigint | undefined;
      if (terminal) {
        terminalFrom = terminal.fromBlock;
        const found = await logsIn(
          ["BetRandomReady", ...TERMINAL_GAMEHUB_EVENTS],
          terminal.fromBlock,
          terminal.toBlock
        );
        readyFound = found.some((log) => log.eventName === "BetRandomReady");
        logs.push(...found);
      }
      // A result delivered before the terminal second, or not yet followed by one, is searched for from the
      // placement block, up to the confirmed head: three confirmations take only 0.6 s at five blocks a second, so
      // the result can land in the placement's own second.
      if (
        !readyFound &&
        (chainState === "randomReady" || chainState === "finalized" || chainState === "voided")
      ) {
        const confirmedThrough = await lastBlockAtOrBefore(
          loaded.client,
          latest.timestamp - confirmationSeconds,
          latest,
          releaseBlock
        );
        let toBlock = placedBlock + readySearchBlocks - 1n;
        if (terminalFrom != null && toBlock >= terminalFrom) toBlock = terminalFrom - 1n;
        if (toBlock > confirmedThrough) toBlock = confirmedThrough;
        // One chunk at a time: the result usually arrives within seconds.
        for (const chunk of getBlockChunks({ chunkBlocks, fromBlock: placedBlock, toBlock })) {
          const ready = await logsIn(["BetRandomReady"], chunk.fromBlock, chunk.toBlock);
          logs.push(...ready);
          if (ready.length) break;
        }
      }

      const timestampedLogs = await attachBlockTimestamps({
        client: loaded.client,
        concurrency: logConcurrency,
        logs
      });
      const row = foldRecentBetLogs({ chainId, gameHub: loaded.gameHub, logs: timestampedLogs })[0];
      if (!row) return null;
      if (chainState && row.state !== chainState)
        return { row: { ...row, state: chainState }, incomplete: true };
      return { row, incomplete: false };
    })(),
    rpcTimeoutMs
  ).catch(() => null);
}

async function attachBlockTimestamps<T extends EventLogLike>({
  client,
  concurrency,
  logs
}: {
  client: PublicClient;
  concurrency: number;
  logs: T[];
}) {
  const blockNumbers = [
    ...new Set(logs.flatMap((log) => (log.blockNumber == null ? [] : [log.blockNumber])))
  ];
  if (blockNumbers.length === 0) return logs;

  const entries = await mapWithConcurrency(blockNumbers, concurrency, async (blockNumber) => {
    try {
      const block = await client.getBlock({ blockNumber });
      return [blockNumber.toString(), block.timestamp] as const;
    } catch {
      return [blockNumber.toString(), undefined] as const;
    }
  });
  const timestamps = new Map(entries.filter(([, timestamp]) => timestamp != null));
  return logs.map((log) => {
    if (log.blockNumber == null || log.blockTimestamp != null) return log;
    const blockTimestamp = timestamps.get(log.blockNumber.toString());
    return blockTimestamp == null ? log : { ...log, blockTimestamp };
  });
}

export async function queryPlayerBets({
  chainId,
  player,
  limit,
  client,
  now = () => Date.now()
}: {
  chainId: number;
  player: string;
  limit?: number;
  client?: PublicClient;
  now?: () => number;
}): Promise<PlayerBetsResponse> {
  const normalizedLimit = clampPlayerBetsLimit(limit);
  const normalizedPlayer = normalizePlayerAddress(player);
  const cacheTtlMs = numberEnv("PLAYER_BETS_CACHE_TTL_MS", DEFAULT_CACHE_TTL_MS);
  const windowBlocks = bigintEnv("PLAYER_BETS_WINDOW_BLOCKS", DEFAULT_PLAYER_WINDOW_BLOCKS);
  const confirmationSeconds = bigintEnv(
    "PLAYER_BETS_CONFIRMATION_SECONDS",
    DEFAULT_CONFIRMATION_SECONDS
  );
  const chunkBlocks = bigintEnv("PLAYER_BETS_LOG_CHUNK_BLOCKS", DEFAULT_LOG_CHUNK_BLOCKS);
  const logConcurrency = numberEnv("PLAYER_BETS_LOG_CONCURRENCY", DEFAULT_LOG_CONCURRENCY);
  const rpcTimeoutMs = numberEnv("PLAYER_BETS_RPC_TIMEOUT_MS", DEFAULT_PLAYER_RPC_TIMEOUT_MS);
  const cacheKey = [
    "player",
    chainId,
    normalizedPlayer.toLowerCase(),
    normalizedLimit,
    windowBlocks,
    confirmationSeconds,
    chunkBlocks,
    logConcurrency,
    rpcTimeoutMs
  ].join(":");
  const cached = recentBetsCache.get(cacheKey);
  if (cached && cached.expiresAt > now()) {
    return { ...(cached.response as PlayerBetsResponse), cached: true };
  }

  const durableStoreEnabled = Boolean(getDurableBetIndexStore());
  const durableRows = await queryDurablePlayerBets({
    chainId,
    limit: normalizedLimit,
    player: normalizedPlayer
  });
  if (durableRows.length > 0) {
    const generatedAt = now();
    const response = {
      ...responseFromRows({
        cached: false,
        chainId,
        generatedAt,
        rows: durableRows,
        source: "postgres"
      }),
      player: normalizedPlayer
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
  if (!shouldUseRpcFallback("PLAYER_BETS_RPC_FALLBACK_ENABLED", durableStoreEnabled)) {
    const response = {
      ...emptyRecentBetsResponse({
        chainId,
        generatedAt: now(),
        source: "postgres"
      }),
      player: normalizedPlayer
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }

  try {
    const response = await withTimeout(
      (async () => {
        const loaded = await loadGameHubClient({ chainId, client });
        const { fromBlock, toBlock } = await resolveBlockWindow({
          client: loaded.client,
          confirmationSeconds,
          release: loaded.release,
          windowBlocks
        });
        if (fromBlock > toBlock) {
          return {
            ...emptyRecentBetsResponse({
              chainId,
              generatedAt: now(),
              source: "rpc-window"
            }),
            player: normalizedPlayer
          };
        }
        const gameHub = loaded.gameHub;

        const placedLogs = await getGameHubLogsInChunks({
          args: { player: normalizedPlayer },
          chunkBlocks,
          concurrency: logConcurrency,
          client: loaded.client,
          eventName: "BetPlaced",
          fromBlock,
          gameHub,
          toBlock
        });
        const betIds = new Set(
          placedLogs
            .map((log) => String(log.args?.positionId ?? log.args?.betId ?? log.args?.id ?? ""))
            .filter(Boolean)
        );
        const logs: Array<EventLogLike & { eventName: GameHubEventName }> = placedLogs.map(
          (log) => ({
            ...log,
            eventName: "BetPlaced"
          })
        );

        if (betIds.size > 0) {
          for (const eventName of GAME_HUB_EVENTS.filter((name) => name !== "BetPlaced")) {
            const eventLogs = await getGameHubLogsInChunks({
              chunkBlocks,
              concurrency: logConcurrency,
              client: loaded.client,
              eventName,
              fromBlock,
              gameHub,
              toBlock
            });
            logs.push(
              ...eventLogs
                .filter((log) =>
                  betIds.has(String(log.args?.positionId ?? log.args?.betId ?? log.args?.id ?? ""))
                )
                .map((log) => ({ ...log, eventName }))
            );
          }
        }

        const rows = foldRecentBetLogs({ chainId, gameHub, logs }).filter(
          (row) => row.player?.toLowerCase() === normalizedPlayer.toLowerCase()
        );
        const generatedAt = now();
        const response: PlayerBetsResponse = {
          schemaVersion: 1,
          cached: false,
          chainId,
          fromBlock: Number(fromBlock),
          generatedAt,
          player: normalizedPlayer,
          rows: rows.slice(0, normalizedLimit),
          source: "rpc-window",
          toBlock: Number(toBlock)
        };
        return response;
      })(),
      rpcTimeoutMs
    );
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  } catch {
    const response = {
      ...emptyRecentBetsResponse({
        chainId,
        generatedAt: now(),
        source: "rpc-window"
      }),
      player: normalizedPlayer
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
}

export async function queryAffiliateBets({
  affiliate,
  asset,
  chainId,
  limit,
  client,
  now = () => Date.now()
}: {
  affiliate: string;
  asset?: string;
  chainId: number;
  limit?: number;
  client?: PublicClient;
  now?: () => number;
}): Promise<AffiliateBetsResponse> {
  const normalizedLimit = clampAffiliateBetsLimit(limit);
  const normalizedAffiliate = normalizeAffiliateAddress(affiliate);
  const normalizedAsset = normalizeOptionalAssetAddress(asset);
  const cacheTtlMs = numberEnv("AFFILIATE_BETS_CACHE_TTL_MS", DEFAULT_CACHE_TTL_MS);
  const windowBlocks = bigintEnv("AFFILIATE_BETS_WINDOW_BLOCKS", DEFAULT_AFFILIATE_WINDOW_BLOCKS);
  const confirmationSeconds = bigintEnv(
    "AFFILIATE_BETS_CONFIRMATION_SECONDS",
    DEFAULT_CONFIRMATION_SECONDS
  );
  const chunkBlocks = bigintEnv("AFFILIATE_BETS_LOG_CHUNK_BLOCKS", DEFAULT_LOG_CHUNK_BLOCKS);
  const logConcurrency = numberEnv("AFFILIATE_BETS_LOG_CONCURRENCY", DEFAULT_LOG_CONCURRENCY);
  const rpcTimeoutMs = numberEnv("AFFILIATE_BETS_RPC_TIMEOUT_MS", DEFAULT_PLAYER_RPC_TIMEOUT_MS);
  const cacheKey = [
    "affiliate",
    chainId,
    normalizedAffiliate.toLowerCase(),
    normalizedAsset?.toLowerCase() ?? "all-assets",
    normalizedLimit,
    windowBlocks,
    confirmationSeconds,
    chunkBlocks,
    logConcurrency,
    rpcTimeoutMs
  ].join(":");
  const cached = recentBetsCache.get(cacheKey);
  if (cached && cached.expiresAt > now()) {
    return { ...(cached.response as AffiliateBetsResponse), cached: true };
  }

  const durableStoreEnabled = Boolean(getDurableBetIndexStore());
  const [durableRows, durableStats] = await Promise.all([
    queryDurableAffiliateBets({
      affiliate: normalizedAffiliate,
      asset: normalizedAsset,
      chainId,
      limit: normalizedLimit
    }),
    queryDurableAffiliateStats({ affiliate: normalizedAffiliate, asset: normalizedAsset, chainId })
  ]);
  if (durableRows.length > 0 || (durableStoreEnabled && (durableStats?.betCount ?? 0) > 0)) {
    const generatedAt = now();
    const response = {
      ...responseFromRows({
        cached: false,
        chainId,
        generatedAt,
        rows: durableRows,
        source: "postgres"
      }),
      affiliate: normalizedAffiliate,
      asset: normalizedAsset,
      stats: durableStats
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
  if (!shouldUseRpcFallback("AFFILIATE_BETS_RPC_FALLBACK_ENABLED", durableStoreEnabled)) {
    const response = {
      ...emptyRecentBetsResponse({
        chainId,
        generatedAt: now(),
        source: "postgres"
      }),
      affiliate: normalizedAffiliate,
      asset: normalizedAsset,
      stats: durableStats
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }

  try {
    const response = await withTimeout(
      (async () => {
        const loaded = await loadGameHubClient({ chainId, client });
        const { fromBlock, toBlock } = await resolveBlockWindow({
          client: loaded.client,
          confirmationSeconds,
          release: loaded.release,
          windowBlocks
        });
        if (fromBlock > toBlock) {
          return {
            ...emptyRecentBetsResponse({
              chainId,
              generatedAt: now(),
              source: "rpc-window"
            }),
            affiliate: normalizedAffiliate,
            asset: normalizedAsset,
            stats: emptyAffiliateStats(normalizedAffiliate)
          };
        }
        const gameHub = loaded.gameHub;
        const logs: Array<EventLogLike & { eventName: GameHubEventName }> = [];

        for (const eventName of GAME_HUB_EVENTS) {
          const eventLogs = await getGameHubLogsInChunks({
            chunkBlocks,
            concurrency: logConcurrency,
            client: loaded.client,
            eventName,
            fromBlock,
            gameHub,
            toBlock
          });
          logs.push(...eventLogs.map((log) => ({ ...log, eventName })));
        }

        const rows = foldRecentBetLogs({ chainId, gameHub, logs }).filter(
          (row) =>
            row.referrerL1?.toLowerCase() === normalizedAffiliate.toLowerCase() &&
            (!normalizedAsset || row.asset?.toLowerCase() === normalizedAsset.toLowerCase())
        );
        const generatedAt = now();
        const response: AffiliateBetsResponse = {
          schemaVersion: 1,
          cached: false,
          chainId,
          affiliate: normalizedAffiliate,
          asset: normalizedAsset,
          fromBlock: Number(fromBlock),
          generatedAt,
          rows: rows.slice(0, normalizedLimit),
          source: "rpc-window",
          stats: affiliateStatsFromRows(normalizedAffiliate, rows),
          toBlock: Number(toBlock)
        };
        return response;
      })(),
      rpcTimeoutMs
    );
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  } catch {
    const response = {
      ...emptyRecentBetsResponse({
        chainId,
        generatedAt: now(),
        source: "rpc-window"
      }),
      affiliate: normalizedAffiliate,
      asset: normalizedAsset,
      stats: null
    };
    recentBetsCache.set(cacheKey, { expiresAt: now() + cacheTtlMs, response });
    return response;
  }
}

async function queryDurableRecentBets({
  chainId,
  gameId,
  limit
}: {
  chainId: number;
  gameId?: Hex;
  limit: number;
}) {
  const store = getDurableBetIndexStore();
  const gameHub = getActiveGameHub(chainId);
  if (!store || !gameHub) return [];
  try {
    return await store.getRecentBets({ chainId, gameHub, gameId, limit });
  } catch {
    return [];
  }
}

async function queryDurablePlayerBets({
  chainId,
  limit,
  player
}: {
  chainId: number;
  limit: number;
  player: Address;
}) {
  const store = getDurableBetIndexStore();
  const gameHub = getActiveGameHub(chainId);
  if (!store || !gameHub) return [];
  try {
    return await store.getPlayerBets({ chainId, gameHub, limit, player });
  } catch {
    return [];
  }
}

async function queryDurableAffiliateBets({
  affiliate,
  asset,
  chainId,
  limit
}: {
  affiliate: Address;
  asset?: Address;
  chainId: number;
  limit: number;
}) {
  const store = getDurableBetIndexStore();
  const gameHub = getActiveGameHub(chainId);
  if (!store || !gameHub) return [];
  try {
    return await store.getAffiliateBets({ affiliate, asset, chainId, gameHub, limit });
  } catch {
    return [];
  }
}

async function queryDurableAffiliateStats({
  affiliate,
  asset,
  chainId
}: {
  affiliate: Address;
  asset?: Address;
  chainId: number;
}) {
  const store = getDurableBetIndexStore();
  const gameHub = getActiveGameHub(chainId);
  if (!store || !gameHub) return null;
  try {
    return await store.getAffiliateStats({ affiliate, asset, chainId, gameHub });
  } catch {
    return null;
  }
}

function emptyAffiliateStats(affiliate: Address): NonNullable<AffiliateBetsResponse["stats"]> {
  return {
    affiliate,
    betCount: 0,
    payout: "0",
    payoutGross: "0",
    settledCount: 0,
    turnover: "0"
  };
}

function affiliateStatsFromRows(
  affiliate: Address,
  rows: readonly BetRow[]
): AffiliateBetsResponse["stats"] {
  if (rows.some((row) => isTerminalBetState(row.state) && !getCasinoFinancials(row))) return null;
  return rows.reduce<NonNullable<AffiliateBetsResponse["stats"]>>((stats, row) => {
    stats.betCount += 1;
    if (isTerminalBetState(row.state)) stats.settledCount += 1;
    const financials = getCasinoFinancials(row);
    stats.turnover = addStringBigints(stats.turnover, financials?.turnover.toString());
    stats.payout = addStringBigints(stats.payout, financials?.award.toString());
    stats.payoutGross = addStringBigints(
      stats.payoutGross,
      row.state === "finalized" ? row.payoutGross : undefined
    );
    return stats;
  }, emptyAffiliateStats(affiliate));
}

function addStringBigints(left: string, right: string | undefined) {
  return (BigInt(left || "0") + BigInt(right || "0")).toString();
}

function responseFromRows({
  cached,
  chainId,
  generatedAt,
  rows,
  source
}: {
  cached: boolean;
  chainId: number;
  generatedAt: number;
  rows: BetRow[];
  source: RecentBetsResponse["source"];
}): RecentBetsResponse {
  const blocks = rows.map((row) => row.updatedBlock);
  return {
    schemaVersion: 1,
    cached,
    chainId,
    fromBlock: blocks.length ? Math.min(...blocks) : 0,
    generatedAt,
    rows,
    source,
    toBlock: blocks.length ? Math.max(...blocks) : 0
  };
}

function emptyRecentBetsResponse({
  chainId,
  generatedAt,
  source
}: {
  chainId: number;
  generatedAt: number;
  source: RecentBetsResponse["source"];
}): RecentBetsResponse {
  return {
    schemaVersion: 1,
    cached: false,
    chainId,
    fromBlock: 0,
    generatedAt,
    rows: [],
    source,
    toBlock: 0
  };
}

export function recentBetsCacheSize() {
  return recentBetsCache.size;
}

export function clearRecentBetsCache() {
  recentBetsCache.clear();
  durableBetIndexStore = undefined;
}
