import type { DomainError, PlaceBetPlan } from "@ssot/ssot";
import { describe, expect, it } from "vitest";

import {
  deriveSlipQuote,
  formatQuote,
  formatStake,
  quoteRaw,
  slipMaxStake,
  stakeText,
  type SlipQuoteInput
} from "./slip-model";

const USDC = 6;
const unit = (value: number) => BigInt(Math.round(value * 1_000_000));

const READY: SlipQuoteInput = {
  access: "testnet",
  hasAccount: true,
  wrongNetwork: false,
  placing: { status: "idle" },
  canCheckTransaction: false,
  availability: "ready",
  perRound: unit(1),
  rounds: 1,
  minPerRound: unit(0.01),
  poolMaxStake: unit(4.05),
  balance: unit(12.4),
  decimals: USDC
};

const failed = (code: DomainError["code"]): SlipQuoteInput["placing"] => ({
  status: "failed",
  error: { code, message: "", severity: "error" }
});
const APPROVAL = { plan: { preview: { needsApproval: true } } as PlaceBetPlan };

describe("quoted amounts", () => {
  it("cut to two decimals from one unit and four below it, never rounding up", () => {
    expect(quoteRaw(1_069_999n, USDC)).toBe(1_060_000n);
    expect(quoteRaw(30_499n, USDC)).toBe(30_400n);
    expect(formatQuote(1_069_999n, USDC)).toBe("1.06");
    expect(formatQuote(30_499n, USDC)).toBe("0.0304");
    expect(formatQuote(1_250_000_000n, USDC)).toBe("1,250.00");
  });

  it("round a minimum the player must pay up to the same grid", () => {
    expect(quoteRaw(123_456n, USDC, "up")).toBe(123_500n);
    expect(quoteRaw(10_000n, USDC, "up")).toBe(10_000n);
    expect(quoteRaw(1_234_000n, USDC, "up")).toBe(1_240_000n);
    expect(quoteRaw(999_950n, USDC, "up")).toBe(1_000_000n);
  });

  it("writes a stake exactly, so the field holds what the wallet signs", () => {
    expect(stakeText(1_250_000_000n, USDC)).toBe("1250.00");
    expect(stakeText(30_400n, USDC)).toBe("0.0304");
    expect(stakeText(123_490n, USDC)).toBe("0.12349");
    expect(formatStake(1_250_000_000n, USDC)).toBe("1,250.00");
  });
});

describe("deriveSlipQuote", () => {
  it("asks for a selection before anything about the stake", () => {
    expect(deriveSlipQuote({ ...READY, missing: "empty", perRound: 0n })).toEqual({
      action: { kind: "blocked", why: "selection" },
      notice: { kind: "selection" }
    });
  });

  it("places the bet when nothing is in the way", () => {
    expect(deriveSlipQuote(READY)).toEqual({ action: { kind: "place", approval: false } });
    expect(
      deriveSlipQuote({ ...READY, placing: { status: "failed", ...APPROVAL } }).action
    ).toEqual({
      kind: "place",
      approval: true
    });
  });

  it("sends a preview to Telegram before anything else", () => {
    expect(deriveSlipQuote({ ...READY, access: "preview", hasAccount: false })).toEqual({
      action: { kind: "telegram" },
      notice: { kind: "closed", access: "preview" }
    });
    expect(deriveSlipQuote({ ...READY, access: "lp" })).toEqual({
      action: { kind: "playOnSepolia" },
      notice: { kind: "closed", access: "lp" }
    });
  });

  it("connects, then switches network, before reading any amount", () => {
    expect(deriveSlipQuote({ ...READY, hasAccount: false, perRound: 0n }).action.kind).toBe(
      "connect"
    );
    expect(deriveSlipQuote({ ...READY, wrongNetwork: true, perRound: 0n })).toEqual({
      action: { kind: "switchNetwork" },
      notice: { kind: "network" }
    });
  });

  it("names the wallet step while signing", () => {
    expect(deriveSlipQuote({ ...READY, placing: { status: "checking" } }).action).toEqual({
      kind: "signing",
      step: "prepare"
    });
    // Planned, but the wallet has not opened yet.
    for (const plan of [undefined, APPROVAL.plan])
      expect(deriveSlipQuote({ ...READY, placing: { status: "signing", plan } }).action).toEqual({
        kind: "signing",
        step: "prepare"
      });
    expect(
      deriveSlipQuote({ ...READY, placing: { status: "signing", stage: "placeBet" } }).action
    ).toEqual({ kind: "signing", step: "one" });
    expect(
      deriveSlipQuote({ ...READY, placing: { status: "signing", stage: "approve" } }).action
    ).toEqual({ kind: "signing", step: "allow" });
    expect(
      deriveSlipQuote({
        ...READY,
        placing: { status: "signing", stage: "placeBet", ...APPROVAL }
      }).action
    ).toEqual({ kind: "signing", step: "bet" });
  });

  it("waits for the pool, and offers to check again when it is not ready", () => {
    expect(deriveSlipQuote({ ...READY, availability: "loading" }).action.kind).toBe("poolLoading");
    expect(deriveSlipQuote({ ...READY, availability: "full" })).toEqual({
      action: { kind: "checkAgain" },
      notice: { kind: "pool", status: "full" }
    });
  });

  it("turns the main button into the fix for the stake", () => {
    expect(deriveSlipQuote({ ...READY, perRound: unit(0.001) })).toEqual({
      action: { kind: "setStake", to: unit(0.01), why: "min" },
      notice: { kind: "min", min: unit(0.01) }
    });
    expect(deriveSlipQuote({ ...READY, perRound: unit(5), poolMaxStake: 1_069_999n })).toEqual({
      action: { kind: "setStake", to: unit(1.06), why: "overMax" },
      notice: { kind: "overMax", max: unit(1.06) }
    });
    expect(deriveSlipQuote({ ...READY, perRound: unit(2), rounds: 3, balance: unit(4) })).toEqual({
      action: { kind: "setStake", to: unit(1.33), why: "balance" },
      notice: { kind: "balance", balance: unit(4) }
    });
  });

  it("blocks a stake the pool has no room for", () => {
    expect(deriveSlipQuote({ ...READY, poolMaxStake: 0n })).toEqual({
      action: { kind: "blocked", why: "noCapacity" },
      notice: { kind: "noCapacity" }
    });
    // A limit under the minimum blocks before the slip asks for a higher stake.
    expect(
      deriveSlipQuote({ ...READY, perRound: 1_000n, poolMaxStake: unit(0.005) }).action
    ).toEqual({ kind: "blocked", why: "noCapacity" });
  });

  it("raises a minimum off the quote's grid to a stake the pool accepts, then places it", () => {
    const offGrid = { ...READY, minPerRound: 123_456n };
    const raise = deriveSlipQuote({ ...offGrid, perRound: 100_000n });
    expect(raise).toEqual({
      action: { kind: "setStake", to: 123_500n, why: "min" },
      notice: { kind: "min", min: 123_500n }
    });
    expect(stakeText(123_500n, USDC)).toBe("0.1235");
    expect(deriveSlipQuote({ ...offGrid, perRound: 123_500n }).action.kind).toBe("place");
  });

  it("lowers to the exact limit when the quoted limit falls under the minimum", () => {
    const tight = { ...READY, minPerRound: 123_456n, poolMaxStake: 123_490n };
    expect(deriveSlipQuote({ ...tight, perRound: 123_500n })).toEqual({
      action: { kind: "setStake", to: 123_490n, why: "overMax" },
      notice: { kind: "overMax", max: 123_490n }
    });
    expect(deriveSlipQuote({ ...tight, perRound: 123_490n }).action.kind).toBe("place");
  });

  it("points to a faucet on the testnet and blocks on a live chain", () => {
    const broke = { ...READY, balance: 1_000n };
    expect(deriveSlipQuote(broke).action).toEqual({ kind: "faucet", asset: "usdc" });
    expect(deriveSlipQuote({ ...broke, access: "live" }).action).toEqual({
      kind: "blocked",
      why: "balance"
    });
    expect(deriveSlipQuote({ ...READY, placing: failed("INSUFFICIENT_NATIVE_BALANCE") })).toEqual({
      action: { kind: "faucet", asset: "eth" },
      notice: { kind: "error", error: "gas" }
    });
    expect(
      deriveSlipQuote({ ...READY, access: "live", placing: failed("INSUFFICIENT_NATIVE_BALANCE") })
        .action.kind
    ).toBe("place");
  });

  it("checks an unconfirmed bet instead of placing it again", () => {
    expect(
      deriveSlipQuote({ ...READY, placing: failed("TX_TIMEOUT"), canCheckTransaction: true })
    ).toEqual({
      action: { kind: "checkTransaction" },
      notice: { kind: "error", error: "unconfirmed" }
    });
    expect(deriveSlipQuote({ ...READY, placing: failed("TX_TIMEOUT") }).action).toEqual({
      kind: "blocked",
      why: "unconfirmed"
    });
  });

  it("says why the last attempt failed and keeps the bet one press away", () => {
    expect(deriveSlipQuote({ ...READY, placing: failed("USER_REJECTED") })).toEqual({
      action: { kind: "place", approval: false },
      notice: { kind: "error", error: "canceled" }
    });
  });
});

describe("slipMaxStake", () => {
  it("takes the lower of the pool's limit and the balance shared by the rounds", () => {
    const base = { decimals: USDC };
    expect(
      slipMaxStake({ ...base, poolMaxStake: unit(4.05), balance: unit(12.4), rounds: 1 })
    ).toBe(unit(4.05));
    expect(
      slipMaxStake({ ...base, poolMaxStake: unit(4.05), balance: unit(12.4), rounds: 5 })
    ).toBe(unit(2.48));
    expect(slipMaxStake({ ...base, balance: 0n, rounds: 1 })).toBe(0n);
    expect(slipMaxStake({ ...base, poolMaxStake: 123_490n, rounds: 1 })).toBe(123_400n);
    expect(slipMaxStake({ ...base, rounds: 1 })).toBeUndefined();
  });
});
