import type { HealthzSnapshot } from "../../server/healthz";
import type { KeeperHealthSnapshot } from "../../server/ops/keeper-health";
import type { OpsGovernanceResponse } from "../governance/types";

/** One thing an operator has to look at: a message of `ops.attention` and its values. */
export type Attention = { key: string; values?: Record<string, string | number> };

/** What was read; `null` is a read that failed, `undefined` one that has not answered yet. */
export type OpsReads = {
  health: HealthzSnapshot | null | undefined;
  keeper: KeeperHealthSnapshot | null | undefined;
  governance: OpsGovernanceResponse | null | undefined;
};

const ZERO_ADDRESS = /^0x0{40}$/;
/** As `/api/healthz` judges it by default. */
const REPORT_LATE_MS = 300_000;

/**
 * Everything that needs an operator, worst first. A paused pool is not here: pausing is how betting
 * is kept closed. Nor is a message written by a service: it can quote a raw RPC error.
 */
export function needsAttention(
  { health, keeper, governance }: OpsReads,
  context: { now: number; symbolOf: (bank: string) => string; ago: (ms: number) => string }
): Attention[] {
  const items: Attention[] = [];
  if (keeper === null) items.push({ key: "keeperUnread" });
  else if (keeper) items.push(...keeperItems(keeper, context));

  if (health === null) items.push({ key: "checksUnread" });
  else if (health) {
    if (health.checks.betIndex.status !== "ok") items.push({ key: "betIndex" });
    if (health.checks.release.status !== "ok") items.push({ key: "release" });
  }

  if (governance === null || governance?.source === "unavailable") {
    items.push({ key: "changesUnread" });
  } else if (governance) {
    if (governance.coverage.stale) items.push({ key: "changesStale" });
    const ready = new Set(
      governance.operations
        .filter(
          ({ state, readyAt }) =>
            state === "ready" || (state === "waiting" && readyAt * 1000 <= context.now)
        )
        .map(({ operationId }) => operationId)
    );
    if (ready.size > 0) items.push({ key: "changesReady", values: { count: ready.size } });
  }
  return items;
}

function keeperItems(
  keeper: KeeperHealthSnapshot,
  {
    now,
    symbolOf,
    ago
  }: { now: number; symbolOf: (bank: string) => string; ago: (ms: number) => string }
): Attention[] {
  // The server answers with the zero address when there is no report to read.
  if (ZERO_ADDRESS.test(keeper.keeper)) return [{ key: "keeperMissing" }];
  if (keeper.status === "stopped") return [{ key: "keeperStopped" }];
  const items: Attention[] = [];
  const age = now - Date.parse(keeper.updatedAt);
  if (!(age <= REPORT_LATE_MS)) {
    items.push(
      Number.isNaN(age) ? { key: "keeperUnread" } : { key: "keeperLate", values: { age: ago(age) } }
    );
  }
  if (keeper.status === "starting") items.push({ key: "keeperStarting" });
  for (const source of keeper.degradedBy ?? []) items.push({ key: `source.${source}` });
  for (const pool of keeper.pools ?? []) {
    const values = { symbol: symbolOf(pool.bank) };
    if (pool.accountingValid === false) items.push({ key: "accounts", values });
    if (pool.capacityHeadroom === "0") items.push({ key: "capacity", values });
  }
  return items;
}
