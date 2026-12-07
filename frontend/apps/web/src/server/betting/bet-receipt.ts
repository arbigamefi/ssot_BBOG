import type { Address, PublicClient } from "viem";
import { isTerminalBetState } from "../../features/betting/bet-state";
import type { BetReceiptResponse } from "../../features/betting/responses";
import { getServerBetIndexStore } from "../bet-index-store";
import { getActiveGameHub, isSameGameHub } from "./active-game-hub";
import { findBetOnChain, proveTerminalTx } from "./receipt-chain";

const CHAIN_TIMEOUT_MS = 8_000;

/** What the chain answers in time, else null. */
async function fromChain<T>(read: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), CHAIN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(), timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One bet's receipt: its row from the bet index, else from the chain, with a finished bet's amounts
 * and payment proven by its terminal transaction.
 */
export async function queryBetReceipt({
  betId,
  chainId,
  client,
  gameHub
}: {
  betId: string;
  chainId: number;
  client?: PublicClient;
  /** The GameHub that issued the bet; the active release's when omitted. */
  gameHub?: Address;
}): Promise<BetReceiptResponse> {
  const store = getServerBetIndexStore();
  const activeHub = getActiveGameHub(chainId);
  const hub = gameHub ?? activeHub;
  // The chain is read through the active release's hub; an earlier hub's receipt is index-only.
  const onChain = Boolean(activeHub && hub && isSameGameHub(activeHub, hub));
  const indexed =
    store && hub ? await store.getBet({ betId, chainId, gameHub: hub }).catch(() => null) : null;
  const found =
    !indexed && onChain ? await fromChain(() => findBetOnChain({ betId, chainId, client })) : null;
  if (found === "missing") return { row: null, source: "chain", missing: true };

  const row = indexed ?? found?.row ?? null;
  const terminalTx = row?.terminalTxHash ?? row?.lastTxHash;
  const proof =
    row && terminalTx && onChain && !found?.incomplete && isTerminalBetState(row.state)
      ? await fromChain(() => proveTerminalTx({ betId, chainId, client, txHash: terminalTx }))
      : null;
  const fromIndex = indexed ? !proof : !onChain && store != null;
  return {
    row: row && proof ? { ...row, ...proof.row } : row,
    source: fromIndex ? "index" : "chain",
    ...(proof?.payment ? { payment: proof.payment } : {}),
    ...(found?.incomplete ? { incomplete: true } : {})
  };
}
