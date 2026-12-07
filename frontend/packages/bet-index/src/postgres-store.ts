import postgres, { type PendingQuery, type Row, type Sql } from "postgres";
import type { Address, Hex } from "viem";
import {
  readGovernanceTimelockDelayChangesSql,
  readGovernanceTimelockOperationsSql,
  writeGovernanceTimelockEventsSql
} from "./governance.js";
import { houseEdgeFromArgs } from "./house-edge.js";
import { betKey, foldBetIndexEvents } from "./lifecycle.js";
import { GAMEHUB_OPERATOR_EVENTS, operatorEventFromArgs } from "./operator-events.js";
import { compareBetRows, normalizeBetRow } from "./rows.js";
import { BET_INDEX_SCHEMA_SQL } from "./schema.js";
import { boundedDays } from "./stats.js";
import type {
  BetIndexCursor,
  BetIndexEvent,
  BetIndexStore,
  BetIndexTotals,
  BetLifecycleState,
  BetRow,
  GameHubEventName,
  VaultProviderLedgerRow
} from "./types.js";
import {
  compareVaultProviderLedgerRows,
  normalizeVaultProviderLedgerAction,
  validateLedgerRange,
  vaultProviderLedgerId
} from "./vault-ledger.js";

export type PostgresBetIndexConfig = {
  connectionString: string;
  connectTimeoutSeconds?: number;
  ssl?: boolean | "require";
};

export function createPostgresBetIndexStore(config: PostgresBetIndexConfig): BetIndexStore {
  const sql = postgres(config.connectionString, {
    connect_timeout: config.connectTimeoutSeconds ?? 5,
    max: 5,
    onnotice: () => undefined,
    ssl: config.ssl ? "require" : undefined,
    transform: postgres.camel
  });

  return createPostgresBetIndexStoreFromSql(sql);
}

export function createPostgresBetIndexStoreFromSql(sql: Sql): BetIndexStore {
  // Only consumed stake and game awards enter monetary aggregates. Returned
  // principal is neither turnover nor winnings.
  // Validate in the aggregation statement too: a newly indexed terminal row
  // arriving after the coverage check must not be silently skipped by SUM.
  // A void books the whole stake back as a player payable: like a refund it consumes nothing.
  const consumed = sql`case when state in ('finalized', 'refunded', 'voided') then
    case when nullif(stake, '')::numeric >= 0
      and nullif(refund_amount, '')::numeric between 0 and nullif(stake, '')::numeric
      and (state <> 'finalized' or nullif(payout, '')::numeric >= 0)
    then case when state = 'finalized' then stake::numeric - refund_amount::numeric else 0 end
    else ('Incomplete casino financials for bet ' || bet_id)::numeric end
    else 0 end`;
  const award = sql`case when state = 'finalized' then nullif(payout, '')::numeric else 0 end`;
  const gross = sql`case when state = 'finalized' then nullif(payout_gross, '')::numeric else 0 end`;
  const totals = sql`
    count(*)::text as bet_count,
    count(*) filter (where state in ('finalized', 'refunded', 'voided'))::text as settled_count,
    count(*) filter (
      where state = 'finalized'
        and ${award} > coalesce(${consumed}, 0)
    )::text as won_count,
    count(distinct player) filter (where player is not null)::text as unique_players,
    coalesce(sum(${consumed}), 0)::text as turnover,
    coalesce(sum(${award}), 0)::text as payout,
    coalesce(sum(${gross}), 0)::text as payout_gross
  `;
  const hubFilter = (gameHub: Address | undefined) =>
    gameHub ? sql`and game_hub = ${gameHub.toLowerCase()}` : sql``;
  // Bet rows with the settlement's HouseEdgeAllocated event, found through gamehub_events_recovery_idx.
  const betsWithHouseEdge = sql`
    bets left join lateral (
      select e.args_json from gamehub_events e
      where e.chain_id = bets.chain_id and e.game_hub = bets.game_hub
        and e.event_name = 'HouseEdgeAllocated'
        and coalesce(e.args_json->>'positionId', e.args_json->>'betId', '0')::numeric
          = bets.bet_id::numeric
      order by e.block_number, e.log_index
      limit 1
    ) house_edge_event on true
  `;
  async function newestBets(where: PendingQuery<Row[]>, limit: number) {
    const rows = await sql`
      select bets.*, house_edge_event.args_json as house_edge from ${betsWithHouseEdge}
      where ${where}
      order by updated_block desc, bet_id desc
      limit ${limit}
    `;
    return rows.map(rowFromDatabase).sort(compareBetRows);
  }
  async function requireFinancialCoverage(chainId: number, asset?: Address, gameHub?: Address) {
    const missing = await sql`
      select bet_id from bets where chain_id = ${chainId}
      ${asset ? sql`and asset = ${asset.toLowerCase()}` : sql``}
      ${hubFilter(gameHub)}
      and state in ('finalized', 'refunded', 'voided') and (
        nullif(stake, '') is null or nullif(refund_amount, '') is null
        or stake::numeric < 0 or refund_amount::numeric < 0
        or refund_amount::numeric > stake::numeric
        or (state = 'finalized' and (nullif(payout, '') is null or payout::numeric < 0))
      ) limit 1
    `;
    if (missing.length) throw new Error("Casino financials are not ready");
  }
  return {
    getUnresolvedBetIds: async ({ chainId, gameHub, afterBetId, limit }) => {
      const rows = await sql`
        select distinct coalesce(e.args_json->>'positionId', e.args_json->>'betId', '0')::numeric as bet_id
        from gamehub_events e
        where e.chain_id = ${chainId} and e.game_hub = ${gameHub.toLowerCase()}
          and e.event_name in ('BetPlaced', 'BetRandomReady')
          and coalesce(e.args_json->>'positionId', e.args_json->>'betId', '0')::numeric > ${String(afterBetId)}
          and not exists (
            select 1 from gamehub_events terminal
            where terminal.chain_id = e.chain_id and terminal.game_hub = e.game_hub
              and terminal.event_name in ('BetFinalized', 'BetRefunded', 'BetVoided')
              and coalesce(terminal.args_json->>'positionId', terminal.args_json->>'betId', '0')::numeric
                = coalesce(e.args_json->>'positionId', e.args_json->>'betId', '0')::numeric
          )
        order by bet_id limit ${limit}
      `;
      return rows.map((row) => BigInt(row.betId));
    },
    initializeSchema: async () => {
      // Primary/backup and web workers can start together. Serialize DDL in a
      // transaction so their CREATE/index locks cannot invert each other.
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(1936945012, 1)`;
        await tx.unsafe(BET_INDEX_SCHEMA_SQL);
      });
    },
    writeGameHubEvents: async (events: readonly BetIndexEvent[]) => {
      if (events.length === 0) return [];
      const rows = foldBetIndexEvents(events);
      await sql.begin(async (tx) => {
        for (const event of events) {
          await tx`
            insert into gamehub_events (
              chain_id, game_hub, block_number, block_timestamp, tx_hash, log_index, event_name,
              args_json
            ) values (
              ${event.chainId},
              ${event.gameHub.toLowerCase()},
              ${event.blockNumber.toString()},
              ${event.blockTimestamp == null ? null : new Date(event.blockTimestamp)},
              ${event.txHash.toLowerCase()},
              ${event.logIndex},
              ${event.eventName},
              ${tx.json(serializeArgs(event.args) as never)}
            )
            on conflict (chain_id, tx_hash, log_index) do nothing
          `;
        }

        for (const row of rows) {
          await upsertBetRow(tx, row);
        }
      });
      return rows;
    },
    writeBetRows: async (rows: readonly BetRow[]) => {
      if (rows.length === 0) return [];
      await sql.begin(async (tx) => {
        for (const row of rows) {
          await upsertBetRow(tx, row);
        }
      });
      return rows.map(normalizeBetRow);
    },
    writeVaultProviderLedgerRows: async (rows) => {
      for (const row of rows) normalizeVaultProviderLedgerAction(row.action);
      await sql.begin(async (tx) => {
        const identities = [
          ...new Set(rows.map((row) => `${row.chainId}:${row.vault.toLowerCase()}`))
        ].sort();
        for (const identity of identities)
          await tx`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`;
        for (const row of rows) await upsertVaultProviderLedgerRow(tx as unknown as SqlTag, row);
      });
      return [...rows];
    },
    replaceVaultProviderLedgerRange: async (range) => {
      validateLedgerRange(range);
      await sql.begin(async (tx) => {
        const identity = `${range.chainId}:${range.vault.toLowerCase()}`;
        await tx`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`;
        await tx`delete from vault_provider_ledger where chain_id = ${range.chainId} and vault = ${range.vault.toLowerCase()} and block_number >= ${range.fromBlock.toString()} and block_number <= ${range.toBlock.toString()}`;
        for (const row of range.rows)
          await upsertVaultProviderLedgerRow(tx as unknown as SqlTag, row);
      });
      return [...range.rows];
    },
    getRecentBets: ({ chainId, gameHub, gameId, limit }) =>
      newestBets(
        sql`chain_id = ${chainId} ${hubFilter(gameHub)}
          ${gameId ? sql`and game_id = ${gameId.toLowerCase()}` : sql``}`,
        limit
      ),
    getBet: async ({ betId, chainId, gameHub }) => {
      const rows = await sql`
        select bets.*, house_edge_event.args_json as house_edge from ${betsWithHouseEdge}
        where chain_id = ${chainId} and game_hub = ${gameHub.toLowerCase()} and bet_id = ${String(betId)}
        limit 1
      `;
      return rows[0] ? rowFromDatabase(rows[0]) : null;
    },
    getPlayerBets: ({ chainId, gameHub, player, limit }) =>
      newestBets(
        sql`chain_id = ${chainId} and player = ${player.toLowerCase()} ${hubFilter(gameHub)}`,
        limit
      ),
    getVaultProviderLedger: async ({
      beforeBlock,
      beforeLogIndex,
      chainId,
      limit,
      owner,
      vault,
      endBlock
    }) => {
      const cursorFilter =
        beforeBlock != null && beforeLogIndex != null
          ? sql`
              and (
                block_number < ${beforeBlock}
                or (block_number = ${beforeBlock} and log_index < ${beforeLogIndex})
              )
            `
          : sql``;
      const rows = await sql`
        select * from vault_provider_ledger
        where chain_id = ${chainId}
          and vault = ${vault.toLowerCase()}
          and (owner = ${owner.toLowerCase()}
            or (action = 'deposit' and caller = ${owner.toLowerCase()})
            or (action = 'transfer' and receiver = ${owner.toLowerCase()}))
          ${cursorFilter}
          ${endBlock == null ? sql`` : sql`and block_number <= ${endBlock}`}
        order by block_number desc, log_index desc
        limit ${limit}
      `;
      return rows.map(vaultProviderLedgerRowFromDatabase).sort(compareVaultProviderLedgerRows);
    },
    getAffiliateBets: ({ affiliate, asset, chainId, gameHub, limit }) =>
      newestBets(
        sql`chain_id = ${chainId} and referrer_l1 = ${affiliate.toLowerCase()}
          ${asset ? sql`and asset = ${asset.toLowerCase()}` : sql``} ${hubFilter(gameHub)}`,
        limit
      ),
    getAffiliateStats: async ({ affiliate, asset, chainId, gameHub }) => {
      await requireFinancialCoverage(chainId, asset, gameHub);
      const assetFilter = asset ? sql`and asset = ${asset.toLowerCase()}` : sql``;
      const rows = await sql`
        select
          ${totals}
        from bets
        where chain_id = ${chainId} and referrer_l1 = ${affiliate.toLowerCase()}
        ${assetFilter} ${hubFilter(gameHub)}
      `;
      const { betCount, settledCount, turnover, payout, payoutGross } = totalsFromDatabase(
        rows[0] ?? {}
      );
      return { affiliate, betCount, settledCount, turnover, payout, payoutGross };
    },
    getCasinoStats: async ({ asset, chainId, gameHub, since }) => {
      await requireFinancialCoverage(chainId, asset, gameHub);
      const rows = await sql`
        select
          ${totals}
        from bets
        where chain_id = ${chainId} and asset = ${asset.toLowerCase()} ${hubFilter(gameHub)}
          ${since != null ? sql`and coalesce(placed_at, updated_at) >= to_timestamp(${since})` : sql``}
      `;
      return { asset: asset.toLowerCase() as Address, ...totalsFromDatabase(rows[0] ?? {}) };
    },
    getGameVolumes: async ({ asset, chainId, gameHub, since }) => {
      await requireFinancialCoverage(chainId, asset, gameHub);
      const rows = await sql`
        select
          game_id,
          ${totals}
        from bets
        where chain_id = ${chainId} and asset = ${asset.toLowerCase()} and game_id is not null ${hubFilter(gameHub)}
          ${since != null ? sql`and coalesce(placed_at, updated_at) >= to_timestamp(${since})` : sql``}
        group by game_id
        order by coalesce(sum(${consumed}), 0) desc, game_id asc
      `;
      return rows.map((row) => ({
        asset: asset.toLowerCase() as Address,
        gameId: String(row.gameId).toLowerCase() as Hex,
        ...totalsFromDatabase(row)
      }));
    },
    getCasinoTimeseries: async ({ asset, chainId, gameHub, days, gameId }) => {
      await requireFinancialCoverage(chainId, asset, gameHub);
      const rows = await sql`
        select
          to_char(date_trunc('day', coalesce(placed_at, updated_at) at time zone 'utc'), 'YYYY-MM-DD') as date,
          ${totals}
        from bets
        where chain_id = ${chainId}
          and asset = ${asset.toLowerCase()}
          ${hubFilter(gameHub)}
          ${gameId ? sql`and game_id = ${gameId.toLowerCase()}` : sql``}
          and coalesce(placed_at, updated_at) >= now() - (${String(boundedDays(days))} || ' days')::interval
        group by date
        order by date asc
      `;
      return rows.map((row) => ({
        asset: asset.toLowerCase() as Address,
        date: String(row.date),
        ...totalsFromDatabase(row)
      }));
    },
    getGameHubOperatorEvents: async ({ chainId, gameHub, limit, eventName }) => {
      const names = eventName ? [eventName] : [...GAMEHUB_OPERATOR_EVENTS];
      const rows = await sql`
        select chain_id, game_hub, block_number, block_timestamp, tx_hash, log_index, event_name, args_json
        from gamehub_events
        where chain_id = ${chainId} and game_hub = ${gameHub.toLowerCase()}
          and event_name in ${sql(names)}
        order by block_number desc, log_index desc
        limit ${limit}
      `;
      return rows.map((row) =>
        operatorEventFromArgs({
          args: (row.argsJson ?? {}) as Record<string, unknown>,
          blockNumber: Number(row.blockNumber),
          blockTimestamp: optionalDateMs(row.blockTimestamp),
          chainId: Number(row.chainId),
          eventName: String(row.eventName) as GameHubEventName,
          gameHub: String(row.gameHub) as Address,
          logIndex: Number(row.logIndex),
          txHash: String(row.txHash) as Hex
        })
      );
    },
    writeGovernanceTimelockEvents: (events) => writeGovernanceTimelockEventsSql(sql, events),
    getGovernanceTimelockOperations: (query) => readGovernanceTimelockOperationsSql(sql, query),
    getGovernanceTimelockDelayChanges: (query) => readGovernanceTimelockDelayChangesSql(sql, query),
    getCursor: async (chainId: number, source: string, cursorKey: string) => {
      const rows = await sql`
        select block_number from indexer_cursors
        where chain_id = ${chainId} and source = ${source} and cursor_key = ${cursorKey.toLowerCase()}
        limit 1
      `;
      const value = rows[0]?.blockNumber;
      return value == null ? null : BigInt(value);
    },
    setCursor: async (cursor: BetIndexCursor) => {
      await sql`
        insert into indexer_cursors (chain_id, source, cursor_key, block_number)
        values (
          ${cursor.chainId},
          ${cursor.source},
          ${cursor.cursorKey.toLowerCase()},
          ${cursor.blockNumber.toString()}
        )
        on conflict (chain_id, source, cursor_key) do update set
          block_number = greatest(indexer_cursors.block_number, excluded.block_number),
          updated_at = now()
      `;
    },
    close: async () => {
      await sql.end();
    }
  };
}

type SqlTag = (strings: TemplateStringsArray, ...parameters: unknown[]) => unknown;

async function upsertVaultProviderLedgerRow(sql: SqlTag, row: VaultProviderLedgerRow) {
  await sql`
    insert into vault_provider_ledger (
      chain_id, pool_id, owner, bank, vault, asset, action, deposit_id,
      tx_hash, block_number, log_index, timestamp, asset_amount, percent,
      withdraw_after, receiver, caller, updated_at
    ) values (
      ${row.chainId}, ${String(row.poolId)}, ${row.owner.toLowerCase()},
      ${row.bank.toLowerCase()}, ${row.vault.toLowerCase()}, ${row.asset.toLowerCase()},
      ${row.action}, ${row.depositId}, ${row.txHash.toLowerCase()}, ${row.blockNumber},
      ${row.logIndex}, ${row.timestamp == null ? null : new Date(row.timestamp)},
      ${row.assets ?? null}, ${row.percent ?? null}, ${row.withdrawAfter ?? null},
      ${row.receiver?.toLowerCase() ?? null}, ${row.caller?.toLowerCase() ?? null}, ${new Date(row.updatedAt)}
    ) on conflict (chain_id, tx_hash, log_index) do update set
      pool_id = excluded.pool_id, owner = excluded.owner, bank = excluded.bank,
      vault = excluded.vault, asset = excluded.asset, action = excluded.action,
      deposit_id = excluded.deposit_id, block_number = excluded.block_number,
      timestamp = excluded.timestamp, asset_amount = excluded.asset_amount,
      percent = excluded.percent, withdraw_after = excluded.withdraw_after,
      receiver = excluded.receiver, caller = excluded.caller, updated_at = excluded.updated_at
  `;
}

/**
 * The newest write sets state and last event, except that a terminal row never returns to an open state:
 * a ready event of the same block written after the void or settlement, for example by a separate
 * watcher, keeps the terminal state and its last event.
 */
async function upsertBetRow(sql: SqlTag, row: BetRow) {
  const normalized = normalizeBetRow(row);
  await sql`
    insert into bets (
      chain_id, game_hub, bet_id, state, game_id, asset, player, referrer_l1, referrer_l2, stake, payout,
      payout_gross, refund_amount, request_id, random_hash, terminal_tx_hash,
      finalized_tx_hash, refunded_tx_hash, voided_tx_hash, void_caller, void_settlement_error_prefix,
      placed_block, placed_at, refund_deadline,
      updated_block, last_tx_hash, last_event_name, updated_at
    ) values (
      ${normalized.chainId},
      ${normalized.gameHub},
      ${normalized.betId},
      ${normalized.state},
      ${normalized.gameId ?? null},
      ${normalized.asset ?? null},
      ${normalized.player ?? null},
      ${normalized.referrerL1 ?? null},
      ${normalized.referrerL2 ?? null},
      ${normalized.stake ?? null},
      ${normalized.payout ?? null},
      ${normalized.payoutGross ?? null},
      ${normalized.refundAmount ?? null},
      ${normalized.requestId ?? null},
      ${normalized.randomHash ?? null},
      ${normalized.terminalTxHash ?? null},
      ${normalized.finalizedTxHash ?? null},
      ${normalized.refundedTxHash ?? null},
      ${normalized.voidedTxHash ?? null},
      ${normalized.voidCaller ?? null},
      ${normalized.voidSettlementErrorPrefix ?? null},
      ${normalized.placedBlock ?? null},
      ${normalized.placedAt == null ? null : new Date(normalized.placedAt)},
      ${normalized.refundDeadline == null ? null : new Date(normalized.refundDeadline)},
      ${normalized.updatedBlock},
      ${normalized.lastTxHash},
      ${normalized.lastEventName},
      ${new Date(normalized.updatedAt)}
    )
    on conflict (chain_id, game_hub, bet_id) do update set
      state = case
        when excluded.updated_block >= bets.updated_block
          and (bets.state not in ('finalized', 'refunded', 'voided')
            or excluded.state in ('finalized', 'refunded', 'voided'))
        then excluded.state
        else bets.state
      end,
      game_id = coalesce(excluded.game_id, bets.game_id),
      asset = coalesce(excluded.asset, bets.asset),
      player = coalesce(excluded.player, bets.player),
      referrer_l1 = coalesce(excluded.referrer_l1, bets.referrer_l1),
      referrer_l2 = coalesce(excluded.referrer_l2, bets.referrer_l2),
      stake = coalesce(excluded.stake, bets.stake),
      payout = coalesce(excluded.payout, bets.payout),
      payout_gross = coalesce(excluded.payout_gross, bets.payout_gross),
      refund_amount = coalesce(excluded.refund_amount, bets.refund_amount),
      request_id = coalesce(excluded.request_id, bets.request_id),
      random_hash = coalesce(excluded.random_hash, bets.random_hash),
      terminal_tx_hash = coalesce(excluded.terminal_tx_hash, bets.terminal_tx_hash),
      finalized_tx_hash = coalesce(excluded.finalized_tx_hash, bets.finalized_tx_hash),
      refunded_tx_hash = coalesce(excluded.refunded_tx_hash, bets.refunded_tx_hash),
      voided_tx_hash = coalesce(excluded.voided_tx_hash, bets.voided_tx_hash),
      void_caller = coalesce(excluded.void_caller, bets.void_caller),
      void_settlement_error_prefix = coalesce(
        excluded.void_settlement_error_prefix, bets.void_settlement_error_prefix
      ),
      placed_block = coalesce(bets.placed_block, excluded.placed_block),
      placed_at = coalesce(bets.placed_at, excluded.placed_at),
      refund_deadline = coalesce(bets.refund_deadline, excluded.refund_deadline),
      updated_block = greatest(bets.updated_block, excluded.updated_block),
      last_tx_hash = case
        when excluded.updated_block >= bets.updated_block
          and (bets.state not in ('finalized', 'refunded', 'voided')
            or excluded.state in ('finalized', 'refunded', 'voided'))
        then excluded.last_tx_hash
        else bets.last_tx_hash
      end,
      last_event_name = case
        when excluded.updated_block >= bets.updated_block
          and (bets.state not in ('finalized', 'refunded', 'voided')
            or excluded.state in ('finalized', 'refunded', 'voided'))
        then excluded.last_event_name
        else bets.last_event_name
      end,
      updated_at = case
        when excluded.updated_block >= bets.updated_block
          and (bets.state not in ('finalized', 'refunded', 'voided')
            or excluded.state in ('finalized', 'refunded', 'voided'))
        then excluded.updated_at
        else bets.updated_at
      end
  `;
}

export function serializeArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).map(([key, value]) => [key, serializeValue(value)])
  );
}

function serializeValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeValue);
  if (value && typeof value === "object") return serializeArgs(value as Record<string, unknown>);
  return value;
}

function totalsFromDatabase(row: Record<string, unknown>): BetIndexTotals {
  return {
    betCount: Number(row.betCount ?? 0),
    settledCount: Number(row.settledCount ?? 0),
    wonCount: Number(row.wonCount ?? 0),
    uniquePlayers: Number(row.uniquePlayers ?? 0),
    turnover: String(row.turnover ?? "0"),
    payout: String(row.payout ?? "0"),
    payoutGross: String(row.payoutGross ?? "0")
  };
}

function rowFromDatabase(row: Record<string, unknown>): BetRow {
  const houseEdge = houseEdgeFromArgs(row.houseEdge);
  return {
    asset: optionalAddress(row.asset),
    betId: String(row.betId),
    chainId: Number(row.chainId),
    finalizedTxHash: optionalHex(row.finalizedTxHash),
    gameHub: String(row.gameHub).toLowerCase() as Address,
    gameId: optionalHex(row.gameId),
    id: betKey(Number(row.chainId), String(row.gameHub), String(row.betId)),
    lastEventName: String(row.lastEventName),
    lastTxHash: String(row.lastTxHash) as Hex,
    payout: optionalString(row.payout),
    payoutGross: optionalString(row.payoutGross),
    placedAt: optionalDateMs(row.placedAt),
    refundDeadline: optionalDateMs(row.refundDeadline),
    placedBlock: optionalNumber(row.placedBlock),
    player: optionalAddress(row.player),
    referrerL1: optionalAddress(row.referrerL1),
    referrerL2: optionalAddress(row.referrerL2),
    randomHash: optionalHex(row.randomHash),
    refundedTxHash: optionalHex(row.refundedTxHash),
    refundAmount: optionalString(row.refundAmount),
    requestId: optionalString(row.requestId),
    state: normalizeState(row.state),
    stake: optionalString(row.stake),
    terminalTxHash: optionalHex(row.terminalTxHash),
    voidedTxHash: optionalHex(row.voidedTxHash),
    voidCaller: optionalAddress(row.voidCaller),
    voidSettlementErrorPrefix: optionalHex(row.voidSettlementErrorPrefix),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.getTime() : Date.now(),
    updatedBlock: Number(row.updatedBlock),
    ...(houseEdge ? { houseEdge } : {})
  };
}

function vaultProviderLedgerRowFromDatabase(row: Record<string, unknown>): VaultProviderLedgerRow {
  const chainId = Number(row.chainId);
  const txHash = String(row.txHash).toLowerCase() as Hex;
  const logIndex = Number(row.logIndex);
  return {
    action: normalizeVaultProviderLedgerAction(row.action),
    asset: String(row.asset).toLowerCase() as Address,
    assets: optionalString(row.assetAmount),
    bank: String(row.bank).toLowerCase() as Address,
    vault: String(row.vault).toLowerCase() as Address,
    depositId: String(row.depositId),
    percent: optionalString(row.percent),
    withdrawAfter: optionalString(row.withdrawAfter),
    blockNumber: Number(row.blockNumber),
    chainId,
    id: vaultProviderLedgerId(chainId, txHash, logIndex),
    logIndex,
    owner: String(row.owner).toLowerCase() as Address,
    poolId: String(row.poolId),
    receiver: optionalAddress(row.receiver),
    caller: optionalAddress(row.caller),
    timestamp: optionalDateMs(row.timestamp),
    txHash,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.getTime() : Date.now()
  };
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function optionalHex(value: unknown) {
  return optionalString(value) as Hex | undefined;
}

function optionalAddress(value: unknown) {
  return optionalString(value) as Address | undefined;
}

function optionalNumber(value: unknown) {
  return value == null ? undefined : Number(value);
}

function optionalDateMs(value: unknown) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function normalizeState(value: unknown): BetLifecycleState {
  if (
    value === "placed" ||
    value === "randomReady" ||
    value === "finalized" ||
    value === "refunded" ||
    value === "voided"
  ) {
    return value;
  }
  return "placed";
}
