import { describe, expect, it } from "vitest";

import en from "../../../i18n/locales/en/common.json";
import { betErrorKind, isContractRevert, isUnconfirmed } from "./bet-error";

describe("betErrorKind", () => {
  it.each([
    "RISK_IN_PAUSED",
    "POOL_INACTIVE",
    "USER_REJECTED",
    "ALLOWANCE_NOT_CONFIRMED",
    "INSUFFICIENT_ALLOWANCE",
    "INSUFFICIENT_BALANCE",
    "INSUFFICIENT_NATIVE_BALANCE",
    "INSUFFICIENT_VRF_FEE",
    "INSUFFICIENT_LIQUIDITY",
    "POOL_CAPACITY_FULL",
    "PLAYER_OPEN_HOLD_LIMIT",
    "GAME_DISABLED",
    "STAKE_BELOW_MINIMUM",
    "HOUSE_EDGE_TOO_HIGH",
    "CHAIN_MISMATCH",
    "WALLET_NOT_CONNECTED",
    "RPC_ERROR",
    "TX_TIMEOUT",
    "TX_REVERTED",
    "BET_CONTEXT_CHANGED",
    "BAD_INPUT"
  ])("has copy of its own for %s", (code) => {
    const kind = betErrorKind({ code });
    expect(kind).not.toBe("unknown");
    expect(en.casino.table.notice.error).toHaveProperty(kind);
  });

  it("tells a paused pool from an inactive one, and a full pool from the player's own limit", () => {
    expect(betErrorKind({ code: "RISK_IN_PAUSED" })).toBe("paused");
    expect(betErrorKind({ code: "POOL_INACTIVE" })).toBe("inactive");
    expect(betErrorKind({ code: "OPEN_HOLD_LIMIT" })).toBe("capacity");
    expect(betErrorKind({ code: "PLAYER_OPEN_HOLD_LIMIT" })).toBe("playerLimit");
  });

  it("says nothing was sent only when the wallet was never called", () => {
    expect(betErrorKind({ code: "OTHER", details: { transactionSubmitted: false } })).toBe(
      "notSubmitted"
    );
    expect(betErrorKind({ code: "OTHER" })).toBe("unknown");
  });
});

describe("isUnconfirmed", () => {
  it("tells a refused signature from a transaction that may have gone through", () => {
    expect(isUnconfirmed({ code: "USER_REJECTED" })).toBe(false);
    expect(isUnconfirmed({ code: "TX_TIMEOUT" })).toBe(true);
    expect(isUnconfirmed({ code: "TX_STATUS_UNKNOWN" })).toBe(true);
    expect(isUnconfirmed(undefined)).toBe(false);
  });
});

describe("isContractRevert", () => {
  it.each([
    ["TX_REVERTED", true],
    ["CONTRACT_REVERT", true],
    ["REVERT_SettlementFailed", true],
    ["SOLVENCY_VIOLATION", true],
    ["BAD_STATE", true],
    ["USER_REJECTED", false],
    ["RPC_ERROR", false],
    ["CHAIN_MISMATCH", false],
    ["WALLET_CONTEXT_CHANGED", false],
    ["TX_TIMEOUT", false],
    ["TX_STATUS_UNKNOWN", false],
    ["UNKNOWN", false],
    ["TransactionExecutionError", false]
  ])("tells a contract revert (%s → %s) from wallet and connection failures", (code, revert) => {
    expect(isContractRevert({ code })).toBe(revert);
  });
});
