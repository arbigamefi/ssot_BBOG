import { describe, expect, it } from "vitest";
import { decodeDiceParams, decodeStakeSpec } from "@ssot/ssot/encoding";

import { dice } from "../dice/dice-game";
import { keno } from "../keno/keno-game";
import { placeBetInput } from "./place-bet-input";
import type { RoomSetup } from "./use-room-setup";

const setup = {
  chainId: 84532,
  meta: { gameId: `0x${"11".repeat(32)}` },
  pool: { poolId: 1 }
} as unknown as RoomSetup;
const affiliate = `0x${"55".repeat(20)}` as const;
const slip = {
  setup,
  game: dice,
  bet: { direction: "under", line: 55 } as const,
  perRound: 25_000_000n,
  rounds: 3,
  houseEdgeBps: 200,
  affiliate
};

describe("placeBetInput", () => {
  it("is the bet on the slip, with the house edge it shows", () => {
    const input = placeBetInput(slip)!;
    expect(input).toMatchObject({
      chainId: 84532,
      gameId: setup.meta.gameId,
      poolId: 1,
      betCount: 3,
      stake: 75_000_000n,
      affiliate,
      maxHouseEdgeBps: 200
    });
    expect(decodeDiceParams(input.params)).toEqual({ direction: "under", target: 55 });
    expect(decodeStakeSpec(input.stakeSpec)).toEqual({
      amountPerRoll: 25_000_000n,
      betCount: 3,
      stopGain: 0n,
      stopLoss: 0n
    });
  });

  it.each([undefined, 0, 0.5, 501])("is no bet at a house edge of %s", (houseEdgeBps) => {
    expect(placeBetInput({ ...slip, houseEdgeBps })).toBeNull();
  });

  it("is no bet without a stake or a choice", () => {
    expect(placeBetInput({ ...slip, perRound: 0n })).toBeNull();
    expect(placeBetInput({ ...slip, game: keno, bet: [] })).toBeNull();
    expect(placeBetInput({ ...slip, game: keno, bet: [7] })).not.toBeNull();
  });
});
