import { KEEPER_DEGRADED_SOURCES } from "@ssot/ssot/keeper-health";
import { describe, expect, it } from "vitest";

import en from "../../i18n/locales/en/common.json";
import type { HealthzSnapshot } from "../../server/healthz";
import type { KeeperHealthSnapshot } from "../../server/ops/keeper-health";
import type { GovernanceOperationView, OpsGovernanceResponse } from "../governance/types";
import { needsAttention, type OpsReads } from "./attention";

const NOW = Date.parse("2026-12-07T10:00:00.000Z");
const context = { now: NOW, symbolOf: () => "USDC", ago: (ms: number) => `${ms / 60_000} min` };

const keeper = (change: Partial<KeeperHealthSnapshot> = {}) =>
  ({
    status: "running",
    keeper: "0x39530000000000000000000000000000000000aa",
    updatedAt: "2026-12-07T09:59:50.000Z",
    pools: [{ bank: "0xb", vault: "0xv", accountingValid: true, capacityHeadroom: "64" }],
    ...change
  }) as KeeperHealthSnapshot;
const health = (betIndex = "ok", release = "ok") =>
  ({ checks: { betIndex: { status: betIndex }, release: { status: release } } }) as HealthzSnapshot;
const governance = (change: Partial<OpsGovernanceResponse> = {}) =>
  ({
    source: "postgres",
    coverage: { stale: false },
    operations: [],
    ...change
  }) as unknown as OpsGovernanceResponse;
const operation = (operationId: string, state: string, readyAt = 0) =>
  ({ operationId, state, readyAt }) as GovernanceOperationView;

const keys = (reads: Partial<OpsReads>) =>
  needsAttention(
    { keeper: keeper(), health: health(), governance: governance(), ...reads },
    context
  ).map(({ key }) => key);

describe("what needs an operator", () => {
  it("is nothing when all is well, or not yet read", () => {
    expect(keys({})).toEqual([]);
    expect(keys({ keeper: undefined, health: undefined, governance: undefined })).toEqual([]);
  });

  it("is every read that failed", () => {
    expect(keys({ keeper: null, health: null, governance: null })).toEqual([
      "keeperUnread",
      "checksUnread",
      "changesUnread"
    ]);
    expect(keys({ governance: governance({ source: "unavailable" }) })).toEqual(["changesUnread"]);
  });

  it("is a keeper that is missing, stopped or starting", () => {
    const missing = { keeper: `0x${"0".repeat(40)}`, status: "degraded" } as const;
    expect(keys({ keeper: keeper({ ...missing, degradedBy: ["scan"] }) })).toEqual([
      "keeperMissing"
    ]);
    expect(keys({ keeper: keeper({ status: "stopped" }) })).toEqual(["keeperStopped"]);
    expect(keys({ keeper: keeper({ status: "starting" }) })).toEqual(["keeperStarting"]);
  });

  it("is a report more than five minutes old", () => {
    expect(
      needsAttention(
        {
          keeper: keeper({ updatedAt: "2026-12-07T09:54:00.000Z" }),
          health: health(),
          governance: governance()
        },
        context
      )
    ).toEqual([{ key: "keeperLate", values: { age: "6 min" } }]);
    expect(keys({ keeper: keeper({ updatedAt: "2026-12-07T09:55:00.000Z" }) })).toEqual([]);
    expect(keys({ keeper: keeper({ updatedAt: "" }) })).toEqual(["keeperUnread"]);
  });

  it("is each job the keeper says is failing, all of which have words", () => {
    expect(
      keys({ keeper: keeper({ status: "degraded", degradedBy: [...KEEPER_DEGRADED_SOURCES] }) })
    ).toEqual(KEEPER_DEGRADED_SOURCES.map((source) => `source.${source}`));
    expect(Object.keys(en.ops.attention.source).sort()).toEqual(
      [...KEEPER_DEGRADED_SOURCES].sort()
    );
  });

  it("is a pool that is full or does not add up, but not one that is paused", () => {
    const pool = (change: object) =>
      keeper({
        pools: [{ bank: "0xb", vault: "0xv", ...change }] as KeeperHealthSnapshot["pools"]
      });
    expect(keys({ keeper: pool({ paused: true }) })).toEqual([]);
    expect(keys({ keeper: pool({ accountingValid: false, capacityHeadroom: "0" }) })).toEqual([
      "accounts",
      "capacity"
    ]);
  });

  it("is the site's own checks", () => {
    expect(keys({ health: health("degraded", "degraded") })).toEqual(["betIndex", "release"]);
  });

  it("is the changes that can be executed, each counted once", () => {
    const later = NOW / 1000 + 60;
    expect(
      needsAttention(
        {
          keeper: keeper(),
          health: health(),
          governance: governance({
            operations: [
              operation("0x1", "ready"),
              operation("0x1", "ready"),
              operation("0x2", "waiting", NOW / 1000),
              operation("0x3", "waiting", later),
              operation("0x4", "executed")
            ]
          })
        },
        context
      )
    ).toEqual([{ key: "changesReady", values: { count: 2 } }]);
  });

  it("is an index that fell behind", () => {
    const coverage = { indexedThroughBlock: 1, indexedThroughAt: 1, stale: true };
    expect(keys({ governance: governance({ coverage }) })).toEqual(["changesStale"]);
  });
});
