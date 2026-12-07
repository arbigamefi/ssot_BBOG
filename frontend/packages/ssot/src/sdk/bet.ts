import type { Address, Hex } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import type { DomainBet } from "../domain";
import type { SdkContext } from "./context";

const { GameHubAbi } = getContractAbis();

/** SSOTTypes.BetState: None, Held, PendingVRF, RandomReady, Settled, Refunded, Voided. */
export const BET_STATE = {
  pendingVrf: 2,
  randomReady: 3,
  settled: 4,
  refunded: 5,
  voided: 6
} as const;

/** GameHub.getBet, as viem decodes it. */
export interface ChainBet {
  betId: bigint;
  gameId: Hex;
  asset: Address;
  bank: Address;
  player: Address;
  stake: bigint;
  reserved: bigint;
  amountPerRoll: bigint;
  betCount: number;
  stopGain: bigint;
  stopLoss: bigint;
  houseEdgeBps: number;
  vrfFeePaid: bigint;
  vrfFeeCharged: bigint;
  vrfCallbackGasLimit: number;
  requestId: bigint;
  randomHash: Hex;
  state: number;
  placedAt: bigint | number;
  refundDeadline: bigint | number;
  vrfRequestedAt: bigint | number;
  resolvedAt: bigint | number;
}

export function readBet({ contracts, read }: SdkContext, betId: bigint, blockNumber?: bigint) {
  return read<ChainBet>({
    address: contracts.gameHub,
    abi: GameHubAbi,
    functionName: "getBet",
    args: [betId],
    blockNumber
  });
}

export function toDomainBet(bet: ChainBet, chainId: number): DomainBet {
  return {
    betId: BigInt(bet.betId),
    chainId,
    gameId: bet.gameId,
    asset: bet.asset,
    bank: bet.bank,
    player: bet.player,
    stake: BigInt(bet.stake),
    reserved: BigInt(bet.reserved),
    amountPerRoll: BigInt(bet.amountPerRoll),
    betCount: Number(bet.betCount),
    stopGain: BigInt(bet.stopGain),
    stopLoss: BigInt(bet.stopLoss),
    houseEdgeBps: Number(bet.houseEdgeBps),
    vrfFeePaid: BigInt(bet.vrfFeePaid),
    vrfFeeCharged: BigInt(bet.vrfFeeCharged),
    vrfCallbackGasLimit: Number(bet.vrfCallbackGasLimit),
    requestId: BigInt(bet.requestId),
    randomHash: bet.randomHash,
    state: betState(Number(bet.state)),
    placedAt: Number(bet.placedAt),
    refundDeadline: Number(bet.refundDeadline),
    vrfRequestedAt: timeOf(bet.vrfRequestedAt),
    resolvedAt: timeOf(bet.resolvedAt),
    settledAt: timeOf(bet.resolvedAt)
  };
}

function betState(state: number): DomainBet["state"] {
  if (state === BET_STATE.randomReady) return "randomReady";
  if (state === BET_STATE.settled) return "finalized";
  if (state === BET_STATE.refunded) return "refunded";
  if (state === BET_STATE.voided) return "voided";
  return "placed";
}

/** Solidity keeps 0 for a time that has not come. */
function timeOf(value: bigint | number | undefined): number | undefined {
  const seconds = Number(value ?? 0);
  return seconds > 0 ? seconds : undefined;
}
