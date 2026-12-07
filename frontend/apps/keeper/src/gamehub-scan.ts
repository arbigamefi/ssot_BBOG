import { getAbiItem, getAddress, type AbiEvent, type Hex } from "viem";
import { VRF_HUB_KEEPER_ABI } from "./abi.js";
import { betEventFromLog } from "./bet-events.js";
import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import { fetchGameHubLogs, GAME_HUB_INDEX_EVENTS } from "./gamehub-logs.js";
import { HeadMonitor } from "./head-monitor.js";
import { BET_INDEX_CURSOR_SOURCE, type IndexWriter } from "./index-writer.js";
import type { Recovery } from "./recovery.js";
import { planScan, type BlockRange } from "./scan.js";

/**
 * Indexed-bet recovery re-reads every requeued bet on chain, so after scans it runs
 * about this often however short the poll interval is.
 */
const REQUEUE_INTERVAL_MS = 300_000;

/** VRFHub receipt events survive a failed entire Hub delivery. */
export const VRF_RESULT_EVENTS = ["ResultReceived", "CallbackAttempt"] as const;

const VRF_RESULT_ABI = VRF_RESULT_EVENTS.map(
  (name) => getAbiItem({ abi: VRF_HUB_KEEPER_ABI, name }) as AbiEvent
);

export type VrfLog = {
  eventName?: string;
  args?: { requestId?: bigint };
  blockNumber?: bigint;
  transactionHash?: Hex;
};

/** Follows GameHub and VRFHub logs over HTTP to the latest block, whatever the WebSocket missed. */
export function createGameHubScan(ctx: KeeperContext, index: IndexWriter, recovery: Recovery) {
  const { config, health, logger, publicClient, queue, store } = ctx;
  const head = new HeadMonitor({ scanner: BET_INDEX_CURSOR_SOURCE, head: "latest", logger });
  // Counting scans rather than elapsed time keeps a 300s poll recovering on every scan.
  const scansPerRequeue =
    config.pollIntervalMs > 0
      ? Math.max(1, Math.ceil(REQUEUE_INTERVAL_MS / config.pollIntervalMs))
      : 1;
  let scansSinceRequeue = 0;
  let scannedThrough = config.startBlock ?? 0n;
  let running = false;

  /** Resolves the request on the canonical consumer, which may serve other pools and Hubs. */
  async function enqueueVrfLog({ args, blockNumber, eventName, transactionHash }: VrfLog) {
    const requestId = args?.requestId;
    if (requestId == null || ctx.stopped) return;
    const request = await ctx.contracts.readVrfRequest(requestId);
    if (getAddress(request.hub) !== getAddress(config.gameHub) || request.state !== "received")
      return;
    ctx.enqueue({
      source: "vrfHub",
      betId: request.betId,
      requestId,
      blockNumber,
      // A later CallbackAttempt can be a retry; only ResultReceived dates the receipt.
      ...(eventName === "ResultReceived" ? { resultBlockNumber: blockNumber } : {}),
      txHash: transactionHash,
      receivedAt: Date.now()
    });
  }

  async function scanRange(range: BlockRange) {
    // One eth_getLogs serves both finalization and the bet index.
    const eventNames =
      config.scanIndexEventsEnabled && store
        ? GAME_HUB_INDEX_EVENTS
        : (["BetPlaced", "BetRandomReady"] as const);
    const logs = await fetchGameHubLogs(publicClient, config.gameHub, eventNames, range);
    const vrfLogs = await publicClient.getLogs({
      address: config.vrfHub,
      events: VRF_RESULT_ABI,
      ...range
    });
    for (const log of vrfLogs) await enqueueVrfLog(log as unknown as VrfLog);
    for (const eventName of ["BetPlaced", "BetRandomReady"] as const) {
      for (const log of logs.get(eventName) ?? []) {
        const event = betEventFromLog("scan", eventName, log);
        if (event) ctx.enqueue(event);
      }
    }
    for (const eventName of eventNames) await index.writeLogs(eventName, logs.get(eventName) ?? []);
    await index.saveCursor(BET_INDEX_CURSOR_SOURCE, range.toBlock);
  }

  async function scan() {
    const latest = await publicClient.getBlockNumber();
    // A lagging RPC node can report a latest block below the cursor: scan nothing and say so.
    head.seed(scannedThrough);
    ctx.writeHealth(health.recordScanHeadBehind(head.observe(latest).behindBy, queue.size));
    if (latest <= scannedThrough) return;

    const fromBlock = scannedThrough === 0n ? latest : scannedThrough + 1n;
    for (const range of planScan(ctx, BET_INDEX_CURSOR_SOURCE, fromBlock, latest)) {
      await scanRange(range);
      scannedThrough = range.toBlock;
      ctx.writeHealth(health.recordScan(scannedThrough, latest, queue.size));
    }
    if (scannedThrough < latest)
      ctx.writeHealth(health.recordScanBehind(latest - scannedThrough, latest, queue.size));
  }

  return {
    enqueueVrfLog,

    get scannedThrough() {
      return scannedThrough;
    },

    /** Continues from the saved cursor when it is ahead of the configured start block. */
    async resume() {
      const cursor = await store?.getCursor(
        config.chainId,
        BET_INDEX_CURSOR_SOURCE,
        config.gameHub
      );
      if (cursor == null || cursor <= scannedThrough) return;
      logger.info("casino.keeper.bet_index_cursor_resumed", {
        configuredStartBlock: scannedThrough.toString(),
        cursorBlock: cursor.toString()
      });
      scannedThrough = cursor;
      ctx.writeHealth(health.recordStarted(scannedThrough, queue.size));
    },

    async run() {
      if (ctx.stopped || running) return;
      running = true;
      try {
        try {
          await scan();
        } finally {
          scansSinceRequeue += 1;
          if (scansSinceRequeue >= scansPerRequeue) {
            scansSinceRequeue = 0;
            await recovery.requeueIndexedBets();
          }
        }
      } catch (error) {
        const description = describeError(error);
        logger.error("casino.keeper.scan_failed", { error: description });
        ctx.writeHealth(health.recordError(description, queue.size, "scan"));
      } finally {
        running = false;
      }
    }
  };
}

export type GameHubScan = ReturnType<typeof createGameHubScan>;
