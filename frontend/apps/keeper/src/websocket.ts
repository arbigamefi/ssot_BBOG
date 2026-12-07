import type { Abi, Address } from "viem";
import { GAME_HUB_KEEPER_ABI, VRF_HUB_KEEPER_ABI } from "./abi.js";
import { betEventFromLog } from "./bet-events.js";
import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import type { GameHubIndexEventName, GameHubLog } from "./gamehub-logs.js";
import { VRF_RESULT_EVENTS, type GameHubScan, type VrfLog } from "./gamehub-scan.js";
import type { IndexWriter } from "./index-writer.js";
import type { Settlement } from "./settlement.js";

const RECONNECT_MS = 2_000;

/** Settles bets as their logs arrive. HTTP scans find whatever a dropped socket misses. */
export function createWebSocketWatchers(
  ctx: KeeperContext,
  { index, scan, settlement }: { index: IndexWriter; scan: GameHubScan; settlement: Settlement }
) {
  const { config, health, logger, queue, store, wsClient } = ctx;
  const unwatchers: Array<() => void> = [];
  let closeSocket: (() => void) | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let closing = false;

  function close() {
    closing = true;
    try {
      for (const unwatch of unwatchers.splice(0)) unwatch();
      const closeCurrent = closeSocket;
      closeSocket = undefined;
      closeCurrent?.();
    } finally {
      closing = false;
    }
  }

  /**
   * viem hands a watcher the raw socket error. Node's WebSocket reports a refused, rejected
   * (HTTP 401/429) or dropped connection as an ErrorEvent whose message is empty, and viem's
   * own socket errors put the RPC URL in theirs, so neither is logged as-is.
   */
  function onError(event: string, error: unknown, eventName?: string) {
    logger.error(event, { eventName, transport: "websocket", error: describeError(error) });
    if (ctx.stopped || closing || retryTimer != null) return;
    // One bounded timer for all watchers. Closing the old socket also discards
    // failed subscriptions before the next attempt; HTTP catch-up stays live.
    retryTimer = setTimeout(() => {
      close();
      retryTimer = undefined;
      void start();
    }, RECONNECT_MS);
  }

  function watch(
    target: { address: Address; abi: Abi; eventName: string; errorEvent: string },
    onLogs: (logs: GameHubLog[]) => void
  ) {
    const { abi, address, errorEvent, eventName } = target;
    unwatchers.push(
      wsClient!.watchContractEvent({
        poll: false,
        address,
        abi,
        eventName,
        onLogs: (logs) => onLogs(logs as unknown as GameHubLog[]),
        onError: (error) => onError(errorEvent, error, eventName)
      })
    );
  }

  function watchGameHub(
    eventName: GameHubIndexEventName,
    onLogs: (logs: GameHubLog[]) => void = () => undefined
  ) {
    watch(
      {
        address: config.gameHub,
        abi: GAME_HUB_KEEPER_ABI,
        eventName,
        errorEvent:
          eventName === "BetRandomReady"
            ? "casino.keeper.gamehub_watch_error"
            : "casino.keeper.gamehub_index_watch_error"
      },
      (logs) => {
        onLogs(logs);
        // A failed write is logged there, and the HTTP scan writes the logs again.
        void ctx.track(index.writeLogs(eventName, logs)).catch(() => undefined);
      }
    );
  }

  function settleReady(logs: GameHubLog[]) {
    for (const log of logs) {
      const event = betEventFromLog("gameHub", "BetRandomReady", log);
      if (!event) continue;
      ctx.enqueue(event);
      void ctx.track(settlement.drain()).catch((error) => {
        logger.error("casino.keeper.ready_drain_failed", { error: describeError(error) });
      });
    }
  }

  function queuePlaced(logs: GameHubLog[]) {
    for (const log of logs) {
      const event = betEventFromLog("gameHub", "BetPlaced", log);
      if (event) ctx.enqueue(event);
    }
  }

  function settleVrfResults(eventName: string, logs: VrfLog[]) {
    const settle = async () => {
      for (const log of logs) await scan.enqueueVrfLog({ ...log, eventName });
      await settlement.drain();
    };
    void ctx.track(settle()).catch((error) => {
      const description = describeError(error);
      logger.error("casino.keeper.vrf_result_recovery_failed", { error: description });
      ctx.writeHealth(health.recordError(description, queue.size, "recovery"));
    });
  }

  async function start() {
    if (!wsClient || ctx.stopped) return;
    try {
      const rpcClient = await wsClient.transport.getRpcClient();
      if (ctx.stopped) {
        rpcClient.close();
        return;
      }
      const onClose = () =>
        onError("casino.keeper.websocket_closed", new Error("WebSocket connection closed"));
      rpcClient.socket.addEventListener("close", onClose);
      closeSocket = () => {
        rpcClient.socket.removeEventListener("close", onClose);
        rpcClient.close();
      };
      watchGameHub("BetRandomReady", settleReady);
      watchGameHub("BetPlaced", queuePlaced);
      if (store)
        for (const eventName of ["BetFinalized", "BetRefunded", "BetVoided"] as const)
          watchGameHub(eventName);
      for (const eventName of VRF_RESULT_EVENTS)
        watch(
          {
            address: config.vrfHub,
            abi: VRF_HUB_KEEPER_ABI,
            eventName,
            errorEvent: "casino.keeper.vrfhub_watch_error"
          },
          (logs) => settleVrfResults(eventName, logs as unknown as VrfLog[])
        );
      logger.info("casino.keeper.websocket_watchers_registered", { watchers: unwatchers.length });
    } catch (error) {
      onError("casino.keeper.websocket_connect_failed", error);
    }
  }

  return {
    start,
    stop() {
      clearTimeout(retryTimer);
      close();
    }
  };
}
