import { getAddress, type Address, type Hex } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import type { SdkContext } from "./context";
import type { GameConfig } from "./types";

const { GameHubAbi } = getContractAbis();

const MAX_ROUNDS = 25;
const MAX_HOUSE_EDGE_BPS = 500;

type AtBlock = { blockNumber?: bigint };

/** A game's terms on chain; throws unless they are the release's. */
export async function getGameConfig(
  context: SdkContext,
  gameId: Hex,
  opts?: AtBlock
): Promise<GameConfig> {
  const { contracts, read, release } = context;
  const blockNumber = await context.block(opts);
  const ofGame = <T>(functionName: string) =>
    read<T>({
      address: contracts.gameHub,
      abi: GameHubAbi,
      functionName,
      args: [gameId],
      blockNumber
    });
  const [module, rounds, gasLimit, edge, disabled] = await Promise.all([
    ofGame<Address>("gameModule").then(getAddress),
    ofGame<number>("gameMaxBetCount").then(Number),
    ofGame<number>("gameCallbackGasLimit").then(Number),
    read<number>({
      address: contracts.gameHub,
      abi: GameHubAbi,
      functionName: "defaultHouseEdgeBps",
      blockNumber
    }).then(Number),
    isGameDisabled(context, gameId, { blockNumber })
  ]);

  const released = release.games[gameId.toLowerCase()];
  const metadata = release.gamesMeta.find(
    (game) => game.gameId.toLowerCase() === gameId.toLowerCase()
  );
  const asReleased =
    released != null &&
    metadata != null &&
    module === getAddress(released) &&
    module === getAddress(metadata.module) &&
    rounds === metadata.maxBetCount &&
    gasLimit === metadata.callbackGasLimit;
  const inBounds =
    rounds > 0 &&
    rounds <= MAX_ROUNDS &&
    Number.isInteger(edge) &&
    edge > 0 &&
    edge <= MAX_HOUSE_EDGE_BPS &&
    gasLimit > 0;
  if (!asReleased || !inBounds)
    throw new Error("Game admission is missing or differs from the authenticated release.");

  return {
    gameId,
    module,
    houseEdgeBps: edge,
    maxBetCount: rounds,
    callbackGasLimit: gasLimit,
    disabled
  };
}

export async function isGameDisabled({ contracts, read }: SdkContext, gameId: Hex, opts?: AtBlock) {
  return Boolean(
    await read<boolean>({
      address: contracts.gameHub,
      abi: GameHubAbi,
      functionName: "gameDisabled",
      args: [gameId],
      blockNumber: opts?.blockNumber
    })
  );
}

export async function quoteVRFFee(
  context: SdkContext,
  gameId: Hex,
  betCount: number,
  gasPriceBudget?: bigint
): Promise<bigint> {
  const blockNumber = await context.block();
  const config = await getGameConfig(context, gameId, { blockNumber });
  if (!Number.isInteger(betCount) || betCount <= 0 || betCount > config.maxBetCount)
    throw new RangeError("Bet count exceeds this game's admitted limit.");
  const gasPrice = gasPriceBudget ?? (await context.publicClient.getGasPrice());
  return readVRFFee(context, gameId, betCount, gasPrice, blockNumber);
}

export async function readVRFFee(
  { contracts, read }: SdkContext,
  gameId: Hex,
  betCount: number,
  gasPrice: bigint,
  blockNumber: bigint
): Promise<bigint> {
  const [fee] = await read<readonly [bigint, number]>({
    address: contracts.gameHub,
    abi: GameHubAbi,
    functionName: "quoteVRFFee",
    args: [gameId, betCount, gasPrice],
    blockNumber
  });
  return fee;
}
