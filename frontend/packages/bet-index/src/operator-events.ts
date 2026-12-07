import { type Address, type Hex, isAddress } from "viem";
import type {
  GameHubEventName,
  GameHubOperatorEvent,
  GameHubOperatorEventBase,
  GameHubOperatorEventName
} from "./types.js";

export const GAMEHUB_OPERATOR_EVENTS: readonly GameHubOperatorEventName[] = [
  "VoidWindowOpened",
  "GameDisabled"
];

export function isOperatorEventName(eventName: string): eventName is GameHubOperatorEventName {
  return (GAMEHUB_OPERATOR_EVENTS as readonly string[]).includes(eventName);
}

type StoredOperatorEvent = Omit<GameHubOperatorEventBase, "caller"> & {
  eventName: GameHubEventName;
  args: Record<string, unknown>;
};

/** Typed VoidWindowOpened or GameDisabled from decoded or stored arguments; malformed rows fail loudly. */
export function operatorEventFromArgs(event: StoredOperatorEvent): GameHubOperatorEvent {
  const base = {
    chainId: event.chainId,
    gameHub: event.gameHub.toLowerCase() as Address,
    blockNumber: event.blockNumber,
    ...(event.blockTimestamp == null ? {} : { blockTimestamp: event.blockTimestamp }),
    txHash: event.txHash.toLowerCase() as Hex,
    logIndex: event.logIndex,
    caller: operatorAddress(event.args.caller)
  };
  if (event.eventName === "VoidWindowOpened")
    return {
      ...base,
      eventName: "VoidWindowOpened",
      poolId: operatorUint(event.args.poolId),
      bank: operatorAddress(event.args.bank),
      cohortEnd: operatorUint(event.args.cohortEnd)
    };
  if (event.eventName === "GameDisabled") {
    const gameId = typeof event.args.gameId === "string" ? event.args.gameId.toLowerCase() : "";
    if (!/^0x[0-9a-f]{64}$/.test(gameId))
      throw new Error("Malformed GameHub operator event gameId");
    return { ...base, eventName: "GameDisabled", gameId: gameId as Hex };
  }
  throw new Error(`Not a GameHub operator event: ${event.eventName}`);
}

function operatorAddress(value: unknown) {
  if (typeof value !== "string" || !isAddress(value, { strict: false }))
    throw new Error("Malformed GameHub operator event address");
  return value.toLowerCase() as Address;
}

function operatorUint(value: unknown) {
  const text = typeof value === "bigint" || typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^\d+$/.test(text))
    throw new Error("Malformed GameHub operator event integer");
  return text;
}
