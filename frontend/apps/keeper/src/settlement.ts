import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import { finalizeIfReady, retryDelayMs } from "./finalizer.js";
import type { IndexWriter } from "./index-writer.js";
import type { QueueItem } from "./queue.js";
import type { FinalizeOutcome } from "./types.js";
import type { VoidExecutor } from "./void-executor.js";

/** Works through the queue: finalizes or refunds each bet that is ready, and retries the rest. */
export function createSettlement(ctx: KeeperContext, index: IndexWriter, voids: VoidExecutor) {
  const { contracts, health, logger, queue } = ctx;
  let draining = false;

  function finish(item: QueueItem, outcome: FinalizeOutcome) {
    if (outcome.kind === "deferred") {
      queue.retry(item, outcome.retryAfterMs);
    } else if (outcome.kind === "failed" && outcome.retryable) {
      const next = queue.retry(item, retryDelayMs(item.attempts));
      logger.warn("casino.keeper.retry_scheduled", {
        betId: item.betId.toString(),
        attempts: next.attempts,
        reason: outcome.reason
      });
    } else {
      queue.complete(item.betId);
    }
    ctx.writeHealth(health.recordFinalizeOutcome(item, outcome, queue.size));
  }

  async function process(item: QueueItem) {
    if (ctx.stopped) {
      queue.complete(item.betId);
      return;
    }
    try {
      const outcome = await finalizeIfReady(item, {
        ...contracts,
        waitFinalizeReceipt: contracts.waitForReceipt,
        materializeReceipt: (event, txHash) => index.writeTerminalBet(event.betId, txHash),
        assessVoid: voids.assess,
        logger
      });
      voids.settle(item.betId, outcome);
      finish(item, outcome);
    } catch (error) {
      const reason = describeError(error);
      queue.retry(item, retryDelayMs(item.attempts));
      logger.error("casino.keeper.process_failed", { betId: item.betId.toString(), error: reason });
      ctx.writeHealth(
        health.recordFinalizeOutcome(item, { kind: "failed", reason, retryable: true }, queue.size)
      );
    }
  }

  return {
    async drain() {
      if (ctx.stopped || draining) return;
      draining = true;
      try {
        for (;;) {
          if (ctx.stopped) return;
          const item = queue.nextReady();
          if (!item) return;
          await ctx.withWriteLock(() => process(item));
        }
      } finally {
        draining = false;
      }
    }
  };
}

export type Settlement = ReturnType<typeof createSettlement>;
