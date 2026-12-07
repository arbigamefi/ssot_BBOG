import type { Hex } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import type { SdkContext } from "./context";
import { executePlan, reconcilePlaceBetTx } from "./execute-bet";
import { getGameConfig, isGameDisabled, quoteVRFFee } from "./game-config";
import { planPlaceBet } from "./plan-bet";
import { getTerminalProof } from "./terminal-proof";
import { createVoid } from "./void";
import { readBet, toDomainBet } from "./bet";
import type { SSOTGameHubAPI } from "./types";

const { GameHubAbi } = getContractAbis();

export function createGameHubApi(context: SdkContext): SSOTGameHubAPI {
  const { contracts, read, write } = context;
  const hub = { address: contracts.gameHub, abi: GameHubAbi };
  return {
    getGameConfig: (gameId, opts) => getGameConfig(context, gameId, opts),
    isGameDisabled: (gameId, opts) => isGameDisabled(context, gameId, opts),
    quoteVRFFee: (gameId, betCount, gasPrice) => quoteVRFFee(context, gameId, betCount, gasPrice),
    planPlaceBet: (input) => planPlaceBet(context, input),
    executePlan: (plan, onStage) => executePlan(context, plan, onStage),
    reconcilePlaceBetTx: (txHash) => reconcilePlaceBetTx(context, txHash),
    refund: (betId) => write({ ...hub, action: "REFUND", functionName: "refund", args: [betId] }),
    finalize: (betId) =>
      write({ ...hub, action: "FINALIZE", functionName: "finalize", args: [betId] }),
    ...createVoid(context),
    getBet: async (betId) => toDomainBet(await readBet(context, betId), context.release.chainId),
    getBetParams: (betId) => read<Hex>({ ...hub, functionName: "getBetParams", args: [betId] }),
    getBetRandomWords: async (betId) => [
      ...(await read<readonly bigint[]>({
        ...hub,
        functionName: "getBetRandomWords",
        args: [betId]
      }))
    ],
    getTerminalProof: (betId) => getTerminalProof(context, betId)
  };
}
