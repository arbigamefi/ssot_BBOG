import type { Address, Hex } from "viem";
import { createMemoryGovernanceTimelockIndex } from "./governance.js";
import { houseEdgeFromArgs } from "./house-edge.js";
import {
  applyEventToBet,
  betIdOf,
  betKey,
  compareEvents,
  isLifecycleEvent,
  isTerminalGameHubEvent
} from "./lifecycle.js";
import { isOperatorEventName, operatorEventFromArgs } from "./operator-events.js";
import { compareBetRows, normalizeBetRow } from "./rows.js";
import {
  affiliateStatsFromRows,
  casinoStatsFromRows,
  casinoTimeseriesFromRows,
  gameVolumesFromRows,
  placedSince
} from "./stats.js";
import type {
  BetHouseEdgeAllocation,
  BetIndexEvent,
  BetIndexQuery,
  BetIndexStore,
  BetRow,
  VaultProviderLedgerRow
} from "./types.js";
import {
  compareVaultProviderLedgerRows,
  isVaultProviderLedgerBeforeCursor,
  normalizeVaultProviderLedgerAction,
  validateLedgerRange,
  vaultProviderLedgerId
} from "./vault-ledger.js";

function same(left: string | undefined, right: string | undefined) {
  return left?.toLowerCase() === right?.toLowerCase();
}

export function createMemoryBetIndexStore(): BetIndexStore {
  const bets = new Map<string, BetRow>();
  const ledger = new Map<string, VaultProviderLedgerRow>();
  const cursors = new Map<string, bigint>();
  const gameHubEvents = new Map<string, BetIndexEvent>();
  const houseEdges = new Map<string, BetHouseEdgeAllocation>();
  const governance = createMemoryGovernanceTimelockIndex();

  function selectBets({
    affiliate,
    asset,
    chainId,
    gameHub,
    gameId,
    player
  }: Omit<BetIndexQuery, "limit">) {
    return [...bets.values()].filter(
      (row) =>
        row.chainId === chainId &&
        (!gameHub || same(row.gameHub, gameHub)) &&
        (!asset || same(row.asset, asset)) &&
        (!gameId || same(row.gameId, gameId)) &&
        (!player || same(row.player, player)) &&
        (!affiliate || same(row.referrerL1, affiliate))
    );
  }

  function withHouseEdge(row: BetRow): BetRow {
    const houseEdge = houseEdges.get(row.id);
    return houseEdge ? { ...row, houseEdge } : row;
  }

  function newestBets({ limit, ...query }: BetIndexQuery) {
    return selectBets(query).sort(compareBetRows).slice(0, limit).map(withHouseEdge);
  }

  function writeLedger(rows: readonly VaultProviderLedgerRow[]) {
    for (const row of rows) normalizeVaultProviderLedgerAction(row.action);
    for (const row of rows) {
      ledger.set(vaultProviderLedgerId(row.chainId, row.txHash, row.logIndex), {
        ...row,
        asset: row.asset.toLowerCase() as Address,
        bank: row.bank.toLowerCase() as Address,
        vault: row.vault.toLowerCase() as Address,
        receiver: row.receiver?.toLowerCase() as Address | undefined,
        caller: row.caller?.toLowerCase() as Address | undefined,
        owner: row.owner.toLowerCase() as Address,
        poolId: String(row.poolId),
        txHash: row.txHash.toLowerCase() as Hex
      });
    }
    return [...rows];
  }

  return {
    initializeSchema: async () => undefined,
    getUnresolvedBetIds: async ({ chainId, gameHub, afterBetId, limit }) => {
      const open = new Set<bigint>();
      const ended = new Set<bigint>();
      for (const event of gameHubEvents.values()) {
        if (event.chainId !== chainId || !same(event.gameHub, gameHub)) continue;
        if (!isLifecycleEvent(event)) continue;
        (isTerminalGameHubEvent(event.eventName) ? ended : open).add(BigInt(betIdOf(event)));
      }
      return [...open]
        .filter((id) => id > afterBetId && !ended.has(id))
        .sort((a, b) => (a < b ? -1 : 1))
        .slice(0, limit);
    },
    writeGameHubEvents: async (events) => {
      const changed = new Map<string, BetRow>();
      for (const event of [...events].sort(compareEvents)) {
        const logKey = `${event.chainId}:${event.txHash.toLowerCase()}:${event.logIndex}`;
        // Like the PostgreSQL primary key, the first copy of a log is kept.
        if (!gameHubEvents.has(logKey)) gameHubEvents.set(logKey, event);
        const key = betKey(event.chainId, event.gameHub, betIdOf(event));
        if (isLifecycleEvent(event)) {
          const existing = bets.get(key);
          const next = applyEventToBet(existing, event);
          if (existing && next.updatedBlock < existing.updatedBlock) continue;
          bets.set(key, next);
          changed.set(key, next);
        } else if (event.eventName === "HouseEdgeAllocated") {
          const houseEdge = houseEdgeFromArgs(event.args);
          if (houseEdge && !houseEdges.has(key)) houseEdges.set(key, houseEdge);
        }
      }
      return [...changed.values()];
    },
    writeBetRows: async (rows) => {
      const normalized = rows.map(normalizeBetRow);
      for (const row of normalized) bets.set(row.id, row);
      return normalized;
    },
    writeVaultProviderLedgerRows: async (rows) => writeLedger(rows),
    replaceVaultProviderLedgerRange: async (range) => {
      validateLedgerRange(range);
      for (const [id, row] of ledger) {
        if (
          row.chainId === range.chainId &&
          same(row.vault, range.vault) &&
          BigInt(row.blockNumber) >= range.fromBlock &&
          BigInt(row.blockNumber) <= range.toBlock
        )
          ledger.delete(id);
      }
      return writeLedger(range.rows);
    },
    getRecentBets: async ({ chainId, gameHub, gameId, limit }) =>
      newestBets({ chainId, gameHub, gameId, limit }),
    getBet: async ({ betId, chainId, gameHub }) => {
      const row = bets.get(betKey(chainId, gameHub, betId));
      return row ? withHouseEdge(row) : null;
    },
    getPlayerBets: async (query) => newestBets(query),
    getAffiliateBets: async (query) => newestBets(query),
    getVaultProviderLedger: async ({
      beforeBlock,
      beforeLogIndex,
      chainId,
      limit,
      owner,
      vault,
      endBlock
    }) =>
      [...ledger.values()]
        .filter(
          (row) =>
            row.chainId === chainId &&
            same(row.vault, vault) &&
            (same(row.owner, owner) ||
              (row.action === "deposit" && same(row.caller, owner)) ||
              (row.action === "transfer" && same(row.receiver, owner))) &&
            (endBlock == null || row.blockNumber <= endBlock) &&
            isVaultProviderLedgerBeforeCursor(row, beforeBlock, beforeLogIndex)
        )
        .sort(compareVaultProviderLedgerRows)
        .slice(0, limit),
    getAffiliateStats: async (query) => affiliateStatsFromRows(query.affiliate, selectBets(query)),
    getCasinoStats: async ({ since, ...query }) =>
      casinoStatsFromRows(query.asset, placedSince(selectBets(query), since)),
    getGameVolumes: async ({ since, ...query }) =>
      gameVolumesFromRows(query.asset, placedSince(selectBets(query), since)),
    getCasinoTimeseries: async ({ days, ...query }) =>
      casinoTimeseriesFromRows(query.asset, days, selectBets(query)),
    getGameHubOperatorEvents: async ({ chainId, gameHub, limit, eventName }) =>
      [...gameHubEvents.values()]
        .filter(
          (event) =>
            event.chainId === chainId &&
            same(event.gameHub, gameHub) &&
            isOperatorEventName(event.eventName) &&
            (!eventName || event.eventName === eventName)
        )
        .sort((a, b) => compareEvents(b, a))
        .slice(0, limit)
        .map((event) =>
          operatorEventFromArgs({ ...event, blockNumber: Number(event.blockNumber) })
        ),
    writeGovernanceTimelockEvents: async (events) => governance.write(events),
    getGovernanceTimelockOperations: async (query) => governance.operations(query),
    getGovernanceTimelockDelayChanges: async (query) => governance.delayChanges(query),
    getCursor: async (chainId, source, cursorKey) =>
      cursors.get(cursorId(chainId, source, cursorKey)) ?? null,
    setCursor: async ({ chainId, source, cursorKey, blockNumber }) => {
      const id = cursorId(chainId, source, cursorKey);
      const previous = cursors.get(id);
      if (previous == null || blockNumber > previous) cursors.set(id, blockNumber);
    }
  };
}

function cursorId(chainId: number, source: string, cursorKey: string) {
  return `${chainId}:${source}:${cursorKey.toLowerCase()}`;
}
