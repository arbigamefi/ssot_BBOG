import { getAddress, type Address, type Hex } from "viem";
import { GAME_HUB_KEEPER_ABI, VRF_HUB_KEEPER_ABI } from "./abi.js";
import type { KeeperClients } from "./rpc.js";
import { mapBetState, mapRequestState } from "./state.js";
import type { BetRead, KeeperConfig, RequestRead } from "./types.js";
import { VOID_PARAMETER_FUNCTIONS, type VoidParameters } from "./void.js";

// Stage-2 admission calls GameHub with 3m execution gas. Transactions also pay intrinsic gas
// (21k + 36 calldata bytes); use the same 3.05m envelope for eth_call and the actual transaction.
export const CASINO_TRANSACTION_GAS = 3_050_000n;

/** The keeper's reads, simulations and transactions on GameHub and VRFHub. */
export function createKeeperContracts(
  config: KeeperConfig,
  { account, chain, publicClient, walletClient }: KeeperClients
) {
  const gameHub = { address: config.gameHub, abi: GAME_HUB_KEEPER_ABI } as const;

  function betCall(functionName: "finalize" | "refund" | "voidBet", betId: bigint) {
    return {
      ...gameHub,
      functionName,
      args: [betId] as const,
      gas: functionName === "voidBet" ? config.voidGasLimit : CASINO_TRANSACTION_GAS
    };
  }

  function simulate(functionName: "finalize" | "refund" | "voidBet", betId: bigint) {
    return publicClient.simulateContract({
      ...betCall(functionName, betId),
      account: account.address
    });
  }

  function write(functionName: "finalize" | "refund" | "voidBet", betId: bigint) {
    return walletClient.writeContract({ ...betCall(functionName, betId), account, chain });
  }

  async function readBet(betId: bigint): Promise<BetRead> {
    const bet = (await publicClient.readContract({
      ...gameHub,
      functionName: "getBet",
      args: [betId]
    })) as unknown as {
      betId: bigint;
      requestId: bigint;
      state: number;
      refundDeadline: bigint;
      bank: Address;
      vrfRequestedAt?: bigint;
    };
    return {
      betId: BigInt(bet.betId),
      requestId: BigInt(bet.requestId),
      state: mapBetState(Number(bet.state)),
      bank: bet.bank,
      refundDeadline: BigInt(bet.refundDeadline),
      ...(bet.vrfRequestedAt == null ? {} : { vrfRequestedAt: BigInt(bet.vrfRequestedAt) })
    };
  }

  async function readVrfRequest(requestId: bigint): Promise<RequestRead> {
    const request = (await publicClient.readContract({
      address: config.vrfHub,
      abi: VRF_HUB_KEEPER_ABI,
      functionName: "getRequest",
      args: [requestId]
    })) as { bank: Address; hub: Address; betId: bigint; state: number };
    return {
      bank: request.bank,
      hub: request.hub,
      betId: request.betId,
      state: mapRequestState(Number(request.state))
    };
  }

  return {
    readBet,
    readVrfRequest,

    /** The bet's VRF request, which must name the bet, its Hub and its Bank. */
    readRequest: async (bet: BetRead) => {
      const request = await readVrfRequest(bet.requestId);
      if (
        request.betId !== bet.betId ||
        getAddress(request.hub) !== getAddress(config.gameHub) ||
        !bet.bank ||
        getAddress(request.bank) !== getAddress(bet.bank)
      ) {
        throw new Error("Canonical VRF request binding does not match Hub position");
      }
      return request;
    },

    /** The latest block's time, in seconds: refund deadlines and void delays are measured against it. */
    readChainTime: async () => (await publicClient.getBlock()).timestamp,

    readVoidParameters: async () => {
      const entries = await Promise.all(
        Object.entries(VOID_PARAMETER_FUNCTIONS).map(async ([key, functionName]) => {
          const value = await publicClient.readContract({ ...gameHub, functionName });
          if (typeof value !== "bigint") throw new Error(`GameHub ${functionName} is unreadable`);
          return [key, value] as const;
        })
      );
      return Object.fromEntries(entries) as VoidParameters;
    },

    readVoidCohortEnd: async (bank: Address) =>
      BigInt(
        (await publicClient.readContract({
          ...gameHub,
          functionName: "voidCohortEnd",
          args: [bank]
        })) as bigint
      ),

    simulateFinalize: async (betId: bigint) => {
      await simulate("finalize", betId);
    },
    simulateRefund: async (betId: bigint) => {
      await simulate("refund", betId);
    },
    /** True when the void branch would run rather than a settlement inside voidBet. */
    simulateVoid: async (betId: bigint) => (await simulate("voidBet", betId)).result === true,

    writeFinalize: (betId: bigint) => write("finalize", betId),
    writeRefund: (betId: bigint) => write("refund", betId),
    writeVoid: (betId: bigint) => write("voidBet", betId),

    waitForReceipt: async (hash: Hex) => {
      const { status, blockNumber, logs } = await publicClient.waitForTransactionReceipt({
        checkReplacement: false,
        hash,
        pollingInterval: 1_000
      });
      return { status, blockNumber, logs };
    }
  };
}
