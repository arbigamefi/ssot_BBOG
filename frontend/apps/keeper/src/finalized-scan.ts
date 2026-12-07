import type { Address } from "viem";
import type { KeeperContext } from "./context.js";
import type { FinalizedScanHealth } from "./health.js";
import { HeadMonitor } from "./head-monitor.js";
import { planScan, type BlockRange } from "./scan.js";

/** KEEPER_FINALIZED_STALL_SECONDS default. */
const DEFAULT_STALL_MS = 3_600_000;

export function finalizedStallMs({ finalizedStallMs: stallMs }: KeeperContext["config"]) {
  return stallMs ?? DEFAULT_STALL_MS;
}

/** A scan of finalized blocks from the release origin, inclusive, with a cursor in the store. */
export function createFinalizedScan(ctx: KeeperContext, source: string, cursorKey: Address) {
  const { config, logger, publicClient, store } = ctx;
  const head = new HeadMonitor({
    scanner: source,
    head: "finalized",
    logger,
    stallMs: finalizedStallMs(config)
  });
  let scannedThrough = (config.casinoRecoveryStartBlock ?? config.startBlock ?? 0n) - 1n;

  return {
    get scannedThrough() {
      return scannedThrough;
    },

    /** Continues from the saved cursor; true when it is ahead of the release origin. */
    async resume() {
      const cursor = await store?.getCursor(config.chainId, source, cursorKey);
      if (cursor == null) return false;
      // The cursor was finalized when written, so a later read below it is a lagging RPC node.
      head.seed(cursor);
      if (cursor <= scannedThrough) return false;
      scannedThrough = cursor;
      return true;
    },

    /** Writes each new range, then advances the cursor: a failed range is retried whole. */
    async run(write: (range: BlockRange) => Promise<void>) {
      const finalized = await publicClient.getBlock({ blockTag: "finalized" });
      if (finalized.number == null)
        throw new Error(`${source} requires a numbered finalized block`);
      // A read below the cursor yields no range: nothing is scanned until the RPC catches up.
      const { behindBy, stalledSince, target } = head.observe(finalized.number);
      for (const range of planScan(ctx, source, scannedThrough + 1n, target)) {
        await write(range);
        await store?.setCursor({
          blockNumber: range.toBlock,
          chainId: config.chainId,
          cursorKey,
          source
        });
        scannedThrough = range.toBlock;
      }
      return {
        scannedThrough: scannedThrough.toString(),
        finalizedBlock: target.toString(),
        ...(behindBy == null ? {} : { finalizedBehindBy: behindBy.toString() }),
        ...(stalledSince == null
          ? {}
          : { finalizedStalledSince: new Date(stalledSince).toISOString() }),
        caughtUp: scannedThrough >= target
      } satisfies FinalizedScanHealth & { caughtUp: boolean };
    }
  };
}
