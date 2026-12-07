import { createKeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import { createGameHubScan } from "./gamehub-scan.js";
import type { KeeperHealthReporter } from "./health.js";
import { createIndexWriter } from "./index-writer.js";
import { createLedgerScan } from "./ledger-scan.js";
import type { FinalizeQueue } from "./queue.js";
import { createRecovery } from "./recovery.js";
import { createSettlement } from "./settlement.js";
import type { KeeperConfig, KeeperEvent, KeeperLogger } from "./types.js";
import { createUpkeep } from "./upkeep.js";
import { VoidConfigurationError } from "./void.js";
import { createVoidExecutor } from "./void-executor.js";
import { createWebSocketWatchers } from "./websocket.js";

const DRAIN_INTERVAL_MS = 500;
const HEARTBEAT_INTERVAL_MS = 10_000;
const REQUEUE_INTERVAL_MS = 300_000;

export type KeeperRuntime = {
  start: () => Promise<void>;
  stop: () => Promise<void>;
  enqueue: (event: KeeperEvent) => void;
  queue: FinalizeQueue;
  health: KeeperHealthReporter;
};

/** Assembles the keeper's parts and runs them on timers. */
export function createKeeperRuntime({
  config,
  logger
}: {
  config: KeeperConfig;
  logger: KeeperLogger;
}): KeeperRuntime {
  const ctx = createKeeperContext(config, logger);
  const { health, queue, store } = ctx;
  const index = createIndexWriter(ctx);
  const recovery = createRecovery(ctx, index, () => voids.wake());
  const voids = createVoidExecutor(ctx, index, recovery);
  const settlement = createSettlement(ctx, index, voids);
  const scan = createGameHubScan(ctx, index, recovery);
  const ledger = createLedgerScan(ctx);
  const upkeep = createUpkeep(ctx, recovery);
  const watchers = createWebSocketWatchers(ctx, { index, scan, settlement });
  const timers: Array<ReturnType<typeof setInterval>> = [];

  function every(intervalMs: number, run: () => Promise<void>) {
    timers.push(setInterval(() => void ctx.track(run()), intervalMs));
  }

  async function checkVoidGas() {
    // A KEEPER_VOID_GAS_LIMIT outside the GameHub floor and Base's cap stops the keeper here. An
    // unreadable GameHub only defers the check to the first void candidate.
    try {
      await voids.requireParameters();
    } catch (error) {
      if (error instanceof VoidConfigurationError) throw error;
      logger.warn("casino.void.parameters_unavailable", { error: describeError(error) });
    }
  }

  async function openIndex() {
    if (!store) return;
    try {
      await store.initializeSchema();
      logger.info("casino.keeper.bet_index_ready");
      await scan.resume();
      await ledger.resume();
      await recovery.requeueIndexedBets();
      await recovery.resume();
    } catch (error) {
      logger.error("casino.keeper.bet_index_schema_initialize_failed", {
        error: describeError(error)
      });
    }
  }

  async function requeueIndexedBets() {
    try {
      await recovery.requeueIndexedBets();
    } catch (error) {
      const description = describeError(error);
      logger.error("casino.keeper.indexed_recovery_failed", { error: description });
      ctx.writeHealth(health.recordError(description, queue.size, "recovery"));
    }
  }

  function startTimers() {
    every(DRAIN_INTERVAL_MS, settlement.drain);
    if (config.pollIntervalMs > 0) every(config.pollIntervalMs, scan.run);
    // Disabling RPC catch-up must not strand the next page of durable work.
    else if (store) every(REQUEUE_INTERVAL_MS, requeueIndexedBets);
    if (ledger.enabled) every(config.vaultProviderLedgerScanIntervalMs, ledger.run);
    every(HEARTBEAT_INTERVAL_MS, async () => {
      ctx.writeHealth(health.recordHeartbeat(queue.size, ctx.rpcUsage.snapshot()));
      await upkeep.run();
    });
  }

  async function start() {
    logger.info("casino.keeper.starting", {
      chainId: config.chainId,
      role: config.role,
      gameHub: config.gameHub,
      vrfHub: config.vrfHub,
      keeper: ctx.account.address,
      scanIndexEventsEnabled: config.scanIndexEventsEnabled,
      startBlock: scan.scannedThrough.toString(),
      scanChunkBlocks: config.scanChunkBlocks.toString(),
      scanMaxChunksPerPass: config.scanMaxChunksPerPass,
      startupScanEnabled: config.startupScanEnabled,
      wsEnabled: Boolean(ctx.wsClient),
      vaultProviderLedgerPoolCount: config.vaultProviderLedgerPools.length,
      vaultProviderLedgerScanIntervalMs: config.vaultProviderLedgerScanIntervalMs,
      voidGasLimit: config.voidGasLimit.toString(),
      poolRegistry: config.poolRegistry
    });
    ctx.writeHealth(health.recordStarted(scan.scannedThrough, queue.size));
    await checkVoidGas();
    await openIndex();
    recovery.checkComplete();

    // Connecting cannot access the store or submit writes. Do not join a stalled
    // handshake on shutdown; the stopped check closes any socket that arrives later.
    void watchers.start();
    startTimers();
    if (config.casinoRecoveryStartBlock != null)
      await health.recordError(
        "Casino lifecycle history is awaiting reconciliation",
        queue.size,
        "recovery"
      );
    void ctx.track(upkeep.run());
    if (config.startupScanEnabled) {
      void ctx.track(scan.run());
      void ctx.track(ledger.run());
    } else {
      logger.info("casino.keeper.startup_scan_skipped", {
        scanIndexEventsEnabled: config.scanIndexEventsEnabled,
        wsEnabled: Boolean(ctx.wsClient)
      });
    }
    ctx.writeHealth(health.recordRunning(scan.scannedThrough, queue.size));
  }

  async function stop() {
    ctx.markStopped();
    timers.forEach(clearInterval);
    watchers.stop();
    await ctx.join();
    await store?.close?.();
    await health.recordStopped(queue.size);
    logger.info("casino.keeper.stopped");
  }

  return { start, stop, enqueue: ctx.enqueue, queue, health };
}
