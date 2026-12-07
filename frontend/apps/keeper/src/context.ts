import { createPostgresBetIndexStore } from "@ssot/bet-index";
import { createKeeperContracts } from "./contracts.js";
import { describeError } from "./errors.js";
import { createFileHealthSink, KeeperHealthReporter } from "./health.js";
import { FinalizeQueue } from "./queue.js";
import { createKeeperClients } from "./rpc.js";
import type { KeeperConfig, KeeperEvent, KeeperLogger } from "./types.js";

/** What the parts of a running keeper share: its clients, queue, health, store and write lock. */
export function createKeeperContext(config: KeeperConfig, logger: KeeperLogger) {
  const clients = createKeeperClients(config);
  const queue = new FinalizeQueue();
  const health = new KeeperHealthReporter({
    config,
    keeper: clients.account.address,
    sink: config.healthPath ? createFileHealthSink(config.healthPath) : undefined
  });
  const store =
    config.betIndexWriteEnabled && config.betIndexDatabaseUrl
      ? createPostgresBetIndexStore({
          connectionString: config.betIndexDatabaseUrl,
          ssl: config.betIndexSsl
        })
      : undefined;
  const operations = new Set<Promise<unknown>>();
  let writeTail: Promise<unknown> = Promise.resolve();
  let stopped = false;

  /** Stop joins tracked operations before closing the shared store or writing final health. */
  function track<T>(operation: Promise<T>): Promise<T> {
    operations.add(operation);
    const done = () => operations.delete(operation);
    void operation.then(done, done);
    return operation;
  }

  function writeHealth(write: Promise<void>) {
    void track(write).catch((error) => {
      logger.error("casino.keeper.health_write_failed", { error: describeError(error) });
    });
  }

  return {
    ...clients,
    config,
    contracts: createKeeperContracts(config, clients),
    health,
    logger,
    queue,
    store,
    track,
    writeHealth,

    get stopped() {
      return stopped;
    },

    enqueue(event: KeeperEvent) {
      queue.enqueue(event, config.role === "backup" ? config.backupDelayMs : 0);
      writeHealth(health.recordEnqueued(event, queue.size));
      logger.info("casino.keeper.enqueued", {
        betId: event.betId.toString(),
        requestId: event.requestId?.toString(),
        source: event.source,
        role: config.role
      });
    },

    /** One transaction at a time: the keeper's account has one nonce sequence. */
    withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
      const result = writeTail.then(operation);
      writeTail = result.catch(() => undefined);
      return result;
    },

    markStopped() {
      stopped = true;
    },

    async join() {
      // In-flight work can enqueue a final health write while it finishes, so join until empty.
      while (operations.size > 0) await Promise.allSettled([...operations]);
      await writeTail;
    }
  };
}

export type KeeperContext = ReturnType<typeof createKeeperContext>;
