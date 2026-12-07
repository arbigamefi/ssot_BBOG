import type { Address, Hex } from "viem";
import { getCasinoFinancials } from "./financials.js";
import { isTerminalBetState } from "./lifecycle.js";
import type {
  BetIndexAffiliateStats,
  BetIndexCasinoStats,
  BetIndexCasinoTimeseriesPoint,
  BetIndexGameVolume,
  BetIndexTotals,
  BetRow
} from "./types.js";

// The memory store's counterpart of the PostgreSQL aggregates.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days of history a timeseries covers. */
export function boundedDays(days: number) {
  return Math.max(1, Math.min(366, Math.trunc(days)));
}

/** When the bet was placed, or last seen if that is unknown; both in milliseconds. */
function placedAt(row: BetRow) {
  return row.placedAt ?? row.updatedAt;
}

/** Keeps bets placed at or after `since`, in unix seconds. */
export function placedSince(rows: readonly BetRow[], since: number | undefined) {
  return since == null ? [...rows] : rows.filter((row) => placedAt(row) >= since * 1000);
}

function totalsOf(rows: readonly BetRow[]): BetIndexTotals {
  let settledCount = 0;
  let wonCount = 0;
  let turnover = 0n;
  let payout = 0n;
  let payoutGross = 0n;
  const players = new Set<string>();
  for (const row of rows) {
    if (row.player) players.add(row.player.toLowerCase());
    if (!isTerminalBetState(row.state)) continue;
    const financials = getCasinoFinancials(row);
    if (!financials) throw new Error("Casino financials are not ready");
    settledCount += 1;
    turnover += financials.turnover;
    payout += financials.award;
    if (row.state !== "finalized") continue;
    payoutGross += BigInt(row.payoutGross || "0");
    if (financials.net > 0n) wonCount += 1;
  }
  return {
    betCount: rows.length,
    settledCount,
    wonCount,
    uniquePlayers: players.size,
    turnover: turnover.toString(),
    payout: payout.toString(),
    payoutGross: payoutGross.toString()
  };
}

function groupBy(rows: readonly BetRow[], keyOf: (row: BetRow) => string) {
  const groups = new Map<string, BetRow[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups];
}

export function affiliateStatsFromRows(
  affiliate: Address,
  rows: readonly BetRow[]
): BetIndexAffiliateStats {
  const { betCount, settledCount, turnover, payout, payoutGross } = totalsOf(rows);
  return { affiliate, betCount, settledCount, turnover, payout, payoutGross };
}

export function casinoStatsFromRows(asset: Address, rows: readonly BetRow[]): BetIndexCasinoStats {
  return { asset: asset.toLowerCase() as Address, ...totalsOf(rows) };
}

export function gameVolumesFromRows(asset: Address, rows: readonly BetRow[]): BetIndexGameVolume[] {
  return groupBy(
    rows.filter((row) => row.gameId),
    (row) => row.gameId!.toLowerCase()
  )
    .map(([gameId, bets]) => ({ ...casinoStatsFromRows(asset, bets), gameId: gameId as Hex }))
    .sort((a, b) => {
      const delta = BigInt(b.turnover) - BigInt(a.turnover);
      return delta === 0n ? a.gameId.localeCompare(b.gameId) : delta > 0n ? 1 : -1;
    });
}

export function casinoTimeseriesFromRows(
  asset: Address,
  days: number,
  rows: readonly BetRow[]
): BetIndexCasinoTimeseriesPoint[] {
  const cutoff = Date.now() - boundedDays(days) * DAY_MS;
  return groupBy(
    rows.filter((row) => placedAt(row) >= cutoff),
    (row) => new Date(placedAt(row)).toISOString().slice(0, 10)
  )
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, bets]) => ({ ...casinoStatsFromRows(asset, bets), date }));
}
