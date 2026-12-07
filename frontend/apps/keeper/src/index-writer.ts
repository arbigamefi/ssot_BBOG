import { enrichFinalizedBetEvents, type BetIndexEvent } from "@ssot/bet-index";
import { readTerminalBet } from "@ssot/bet-index/terminal-bet";
import type { Address, Hex, PublicClient } from "viem";
import { GAME_HUB_KEEPER_ABI } from "./abi.js";
import { createBlockClock } from "./block-time.js";
import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import type { GameHubIndexEventName, GameHubLog } from "./gamehub-logs.js";

export const BET_INDEX_CURSOR_SOURCE = "gamehub-events";

/** GameHub logs of one event as bet-index events, with block times and a settlement's unused stake. */
export async function toBetIndexEvents(
  client: Pick<PublicClient, "getBlock" | "readContract">,
  { chainId, gameHub }: { chainId: number; gameHub: Address },
  eventName: GameHubIndexEventName,
  logs: readonly GameHubLog[]
): Promise<BetIndexEvent[]> {
  const timeOf = createBlockClock(client);
  const events = await Promise.all(
    logs.map(async ({ args, blockNumber, blockTimestamp, logIndex, transactionHash }) => {
      if (blockNumber == null || logIndex == null || transactionHash == null) return [];
      return [
        {
          args: args ?? {},
          blockNumber,
          blockTimestamp:
            blockTimestamp == null
              ? await timeOf(blockNumber).catch(() => undefined)
              : Number(blockTimestamp) * 1000,
          chainId,
          eventName,
          gameHub,
          logIndex,
          txHash: transactionHash
        }
      ];
    })
  );
  return enrichFinalizedBetEvents(client, events.flat());
}

/** Writes GameHub logs and finished bets to the bet index; without a store it does nothing. */
export function createIndexWriter({ config, logger, publicClient, store }: KeeperContext) {
  return {
    async writeLogs(eventName: GameHubIndexEventName, logs: readonly GameHubLog[]) {
      if (!store || logs.length === 0) return;
      try {
        const events = await toBetIndexEvents(publicClient, config, eventName, logs);
        if (events.length > 0) await store.writeGameHubEvents(events);
      } catch (error) {
        logger.error("casino.keeper.bet_index_write_failed", {
          eventName,
          error: describeError(error)
        });
        throw error;
      }
    },

    /** Records that every log of `source` through `blockNumber` is stored. */
    async saveCursor(source: string, blockNumber: bigint) {
      await store?.setCursor({
        blockNumber,
        chainId: config.chainId,
        cursorKey: config.gameHub,
        source
      });
    },

    /** Stores the bet its terminal transaction ended, ahead of the event scan. */
    async writeTerminalBet(betId: bigint, txHash: Hex) {
      if (!store) return;
      const terminal = await readTerminalBet({
        abi: GAME_HUB_KEEPER_ABI,
        betId,
        chainId: config.chainId,
        client: publicClient,
        gameHub: config.gameHub,
        txHash
      });
      if (!terminal) throw new Error(`terminal receipt log not found for bet ${betId}`);
      await store.writeBetRows([terminal.row]);
      if (terminal.houseEdgeEvent) await store.writeGameHubEvents([terminal.houseEdgeEvent]);
      logger.info("casino.keeper.receipt_materialized", {
        betId: betId.toString(),
        eventName: terminal.row.lastEventName,
        txHash
      });
    }
  };
}

export type IndexWriter = ReturnType<typeof createIndexWriter>;
