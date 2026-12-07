import { getAddress, type Address } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import { BET_STATE, readBet } from "./bet";
import type { SdkContext } from "./context";
import { GAME_HUB_CALL_ABI } from "./execute-bet";
import type { SSOTGameHubAPI } from "./types";

const { GameHubAbi, VRFHubAbi } = getContractAbis();

/**
 * Gas limit for GameHub.voidBet. The contract hands the settlement attempt exactly 10M gas
 * (VOID_SETTLEMENT_GAS) and keeps a 600k reserve for the void branch; the measured minimum
 * transaction limit is about 10.67M. Base caps a transaction at 16,777,216 gas (EIP-7825).
 */
export const VOID_BET_GAS_LIMIT = 11_000_000n;

/** IVRFHub.RequestState.Received. */
const REQUEST_RECEIVED = 2;

export function createVoid(context: SdkContext): Pick<SSOTGameHubAPI, "getVoidStatus" | "voidBet"> {
  const { contracts, publicClient, read } = context;
  const hub = { address: contracts.gameHub, abi: GameHubAbi };

  // GameHub constants: read once per client, and again after a failed read.
  let delays: Promise<{ voidDelay: bigint; publicVoidDelay: bigint }> | undefined;
  function readDelays() {
    delays ??= Promise.all([
      read<bigint>({ ...hub, functionName: "VOID_DELAY" }),
      read<bigint>({ ...hub, functionName: "PUBLIC_VOID_DELAY" })
    ]).then(
      ([voidDelay, publicVoidDelay]) => ({
        voidDelay: BigInt(voidDelay),
        publicVoidDelay: BigInt(publicVoidDelay)
      }),
      (error: unknown) => {
        delays = undefined;
        throw error;
      }
    );
    return delays;
  }

  return {
    async getVoidStatus(betId, opts) {
      const blockNumber = await context.block(opts);
      const [block, bet, { voidDelay, publicVoidDelay }] = await Promise.all([
        publicClient.getBlock({ blockNumber }),
        readBet(context, betId, blockNumber),
        readDelays()
      ]);
      const bank = getAddress(bet.bank);
      const [cohortEnd, request] = await Promise.all([
        read<bigint>({ ...hub, functionName: "voidCohortEnd", args: [bank], blockNumber }),
        read<{ bank: Address; hub: Address; betId: bigint; payer: Address; state: number }>({
          address: contracts.vrfHub,
          abi: VRFHubAbi,
          functionName: "getRequest",
          args: [bet.requestId],
          blockNumber
        })
      ]);
      const resultReceived = Number(request.state) === REQUEST_RECEIVED;
      // GameHub refuses a request bound to another bet with InvalidRandomReceipt; fail closed the same way.
      if (
        resultReceived &&
        (BigInt(request.betId) !== betId ||
          getAddress(request.hub) !== contracts.gameHub ||
          getAddress(request.bank) !== bank ||
          getAddress(request.payer) !== getAddress(bet.player))
      )
        throw new Error("The VRF request bound to this bet differs from the bet.");

      // The rule of GameHub.voidBet (ADR-0037 §7.2).
      const requestedAt = BigInt(bet.vrfRequestedAt);
      const inWindow = requestedAt <= BigInt(cohortEnd);
      const eligibleAt = requestedAt + (inWindow ? voidDelay : publicVoidDelay);
      const state = Number(bet.state);
      const open = state === BET_STATE.pendingVrf || state === BET_STATE.randomReady;
      return {
        betId,
        voidable: open && resultReceived && block.timestamp >= eligibleAt,
        eligibleAt: Number(eligibleAt),
        inWindow,
        resultReceived,
        blockNumber,
        blockTimestamp: Number(block.timestamp)
      };
    },

    async voidBet(betId) {
      const result = await context.write({
        action: "VOID_BET",
        address: contracts.gameHub,
        abi: GAME_HUB_CALL_ABI,
        functionName: "voidBet",
        args: [betId],
        // Fixed: the outcome must never depend on a wallet's estimate (ADR-0037 §7.2).
        gas: VOID_BET_GAS_LIMIT
      });
      if (!result.ok) return result;
      try {
        const receipt = await publicClient.getTransactionReceipt({ hash: result.txHash });
        const emitted = (eventName: string) =>
          context
            .extractEventArgs({ ...hub, receiptLogs: receipt.logs, eventName })
            .some((args) => args.positionId != null && BigInt(args.positionId as bigint) === betId);
        if (emitted("BetVoided")) return { ...result, outcome: "voided" };
        if (emitted("BetFinalized")) return { ...result, outcome: "settled" };
      } catch {
        // The transaction is mined; without its receipt the outcome stays unreported.
      }
      return result;
    }
  };
}
