import type { Address, Hex } from "viem";
import { betKey } from "./lifecycle.js";
import type { BetRow } from "./types.js";

export function normalizeBetRow({ houseEdge: _derived, ...row }: BetRow): BetRow {
  return {
    ...row,
    asset: row.asset?.toLowerCase() as Address | undefined,
    betId: String(row.betId),
    chainId: Number(row.chainId),
    finalizedTxHash: row.finalizedTxHash?.toLowerCase() as Hex | undefined,
    gameHub: row.gameHub.toLowerCase() as Address,
    gameId: row.gameId?.toLowerCase() as Hex | undefined,
    id: betKey(row.chainId, row.gameHub, row.betId),
    lastTxHash: row.lastTxHash.toLowerCase() as Hex,
    player: row.player?.toLowerCase() as Address | undefined,
    referrerL1: row.referrerL1?.toLowerCase() as Address | undefined,
    referrerL2: row.referrerL2?.toLowerCase() as Address | undefined,
    randomHash: row.randomHash?.toLowerCase() as Hex | undefined,
    refundedTxHash: row.refundedTxHash?.toLowerCase() as Hex | undefined,
    terminalTxHash: row.terminalTxHash?.toLowerCase() as Hex | undefined,
    voidedTxHash: row.voidedTxHash?.toLowerCase() as Hex | undefined,
    voidCaller: row.voidCaller?.toLowerCase() as Address | undefined,
    voidSettlementErrorPrefix: row.voidSettlementErrorPrefix?.toLowerCase() as Hex | undefined
  };
}

export function compareBetRows(a: BetRow, b: BetRow) {
  if (b.updatedBlock !== a.updatedBlock) return b.updatedBlock - a.updatedBlock;
  const aId = BigInt(a.betId);
  const bId = BigInt(b.betId);
  if (bId === aId) return 0;
  return bId > aId ? 1 : -1;
}
