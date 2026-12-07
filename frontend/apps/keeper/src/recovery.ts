import { betEventFromLog } from "./bet-events.js";
import type { KeeperContext } from "./context.js";
import { fetchGameHubLogs, GAME_HUB_INDEX_EVENTS } from "./gamehub-logs.js";
import type { IndexWriter } from "./index-writer.js";
import { planScan } from "./scan.js";

const PAGE_SIZE = 50;

/**
 * Finds every open bet again after a start: the indexed ones a page at a time, and every bet in the
 * GameHub logs since the release origin. On-chain getBet makes each replay idempotent.
 */
export function createRecovery(ctx: KeeperContext, index: IndexWriter, onComplete: () => void) {
  const { config, health, logger, queue, store } = ctx;
  const origin = config.casinoRecoveryStartBlock;
  const source = `casino-open-bets-v1:${origin ?? 0n}`;
  let afterBetId = 0n;
  let requeueing = false;
  let requeuedOnce = false;
  let scannedThrough = origin == null ? 0n : origin - 1n;
  let startupHead: bigint | undefined;
  let complete = false;

  /**
   * ADR-0037 §7.3 rule 3 orders voids by VRF request time, which only holds once every earlier
   * candidate is known. After a start, the history scan must reach the head it saw first and the
   * indexed open bets must have been requeued once. Latches.
   */
  function checkComplete() {
    if (complete) return true;
    const history = origin == null || (startupHead != null && scannedThrough >= startupHead);
    if (!history || (store && !requeuedOnce)) return false;
    complete = true;
    logger.info("casino.void.startup_recovery_complete", {
      recoveryScannedThrough: scannedThrough.toString(),
      startupHead: startupHead?.toString()
    });
    ctx.writeHealth(health.recordVoidStartupRecovery(true, queue.size));
    onComplete();
    return true;
  }

  return {
    checkComplete,

    /** For the log line that says what a void is still waiting for. */
    progress: () => ({
      recoveryScannedThrough: scannedThrough.toString(),
      startupHead: startupHead?.toString(),
      indexedRequeueComplete: requeuedOnce
    }),

    /** Continues the history scan from its saved cursor. */
    async resume() {
      if (!store || origin == null) return;
      const cursor = await store.getCursor(config.chainId, source, config.gameHub);
      if (cursor != null && cursor > scannedThrough) scannedThrough = cursor;
    },

    async requeueIndexedBets() {
      if (!store || ctx.stopped || requeueing) return;
      requeueing = true;
      try {
        const ids = await store.getUnresolvedBetIds({
          chainId: config.chainId,
          gameHub: config.gameHub,
          afterBetId,
          limit: PAGE_SIZE
        });
        for (const betId of ids)
          if (!queue.has(betId)) ctx.enqueue({ source: "scan", betId, receivedAt: Date.now() });
        // Rotate rather than repeatedly selecting a stale/poisoned prefix. Restart
        // intentionally begins at zero.
        const lastPage = ids.length < PAGE_SIZE;
        afterBetId = lastPage ? 0n : ids[ids.length - 1]!;
        if (lastPage && !requeuedOnce) {
          requeuedOnce = true;
          checkComplete();
        }
      } finally {
        requeueing = false;
      }
    },

    async scanHistory() {
      if (origin == null) return;
      const latest = await ctx.publicClient.getBlockNumber();
      startupHead ??= latest;
      for (const range of planScan(ctx, source, scannedThrough + 1n, latest)) {
        const logs = await fetchGameHubLogs(
          ctx.publicClient,
          config.gameHub,
          GAME_HUB_INDEX_EVENTS,
          range
        );
        for (const eventName of ["BetPlaced", "BetRandomReady"] as const) {
          for (const log of logs.get(eventName) ?? []) {
            const event = betEventFromLog("scan", eventName, log);
            if (event && !queue.has(event.betId)) ctx.enqueue(event);
          }
        }
        // Persist discovered work before the independent cursor. Without a DB this cursor is deliberately
        // memory-only: restarting replays the complete release history, never an old ready-only checkpoint.
        for (const eventName of GAME_HUB_INDEX_EVENTS)
          await index.writeLogs(eventName, logs.get(eventName) ?? []);
        await index.saveCursor(source, range.toBlock);
        scannedThrough = range.toBlock;
      }
      await health.recordRecoveryScan(scannedThrough, queue.size, scannedThrough >= latest);
      checkComplete();
    }
  };
}

export type Recovery = ReturnType<typeof createRecovery>;
