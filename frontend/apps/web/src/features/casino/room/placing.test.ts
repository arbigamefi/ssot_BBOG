import { describe, expect, it } from "vitest";
import type { DomainError, PlaceBetPlan } from "@ssot/ssot";

import { IDLE, reducePlacing, type PlacingEvent } from "./placing";

const TX = `0x${"ab".repeat(32)}` as const;
const plan = { preview: { needsApproval: true } } as PlaceBetPlan;
const error = (code: string): DomainError => ({ code, message: code, severity: "error" });
const run = (...events: PlacingEvent[]) => events.reduce(reducePlacing, IDLE);

const signed: PlacingEvent[] = [
  { type: "check" },
  { type: "sign", plan },
  { type: "stage", stage: "placeBet" }
];
const mined: PlacingEvent[] = [
  ...signed,
  { type: "sent", result: { placeBetTx: { ok: true, txHash: TX } } }
];

describe("placing a bet", () => {
  it("is checked, signed and placed", () => {
    expect(run({ type: "check" }).status).toBe("checking");
    expect(run(...signed)).toEqual({ status: "signing", plan, stage: "placeBet" });
    expect(
      run(...signed, { type: "sent", result: { placeBetTx: { ok: true, txHash: TX }, betId: 12n } })
    ).toMatchObject({ status: "placed", betId: 12n, txHash: TX });
  });

  it("fails with what went wrong, and a new check forgets it", () => {
    const failed = run(...signed, { type: "fail", error: error("USER_REJECTED") });
    expect(failed).toMatchObject({ status: "failed", error: { code: "USER_REJECTED" }, plan });
    expect(reducePlacing(failed, { type: "check" })).toEqual({ status: "checking" });
    expect(reducePlacing(failed, { type: "reset" })).toEqual({ status: "idle" });
  });

  it("keeps the hash of a transaction that failed, but not of one never sent", () => {
    const send = (txHash: `0x${string}`) =>
      run(...signed, {
        type: "sent",
        result: { placeBetTx: { ok: false, txHash, error: error("TX_TIMEOUT") } }
      });
    expect(send(TX)).toMatchObject({ status: "failed", txHash: TX });
    expect(send("0x0").txHash).toBeUndefined();
  });

  it("looks for a confirmed bet whose number is missing", () => {
    expect(run(...mined)).toMatchObject({ status: "mined", txHash: TX });
    expect(run(...mined, { type: "lookUp" }, { type: "found", betId: 12n })).toMatchObject({
      status: "placed",
      betId: 12n
    });
  });

  it("lets the bet be placed again only once its transaction is known to have reverted", () => {
    const after = (code: string) =>
      run(...mined, { type: "lookUp" }, { type: "notFound", error: error(code) });
    expect(after("TX_STATUS_UNKNOWN").status).toBe("mined");
    expect(after("TX_REVERTED").status).toBe("failed");
  });
});
