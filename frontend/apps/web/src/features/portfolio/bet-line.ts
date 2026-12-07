import { getCasinoFinancials } from "@ssot/bet-index/financials";
import type { SSOTRelease } from "@ssot/ssot/release";
import type { BetRow } from "@ssot/bet-index/types";

import { isTerminalBetState } from "@ssot/bet-index/lifecycle";
import { buildReceiptPath } from "../receipt/receipt-path";

/**
 * How a bet stands for its player. `settled` is a finished bet whose amounts are not all indexed:
 * it is never called a win or a loss. A refund and a void return the stake, so neither is a loss.
 */
export type BetStatus =
  | "placed"
  | "randomReady"
  | "won"
  | "lost"
  | "even"
  | "settled"
  | "refunded"
  | "voided";

export const BET_FILTERS = ["all", "open", "won", "lost", "returned"] as const;
export type BetFilter = (typeof BET_FILTERS)[number];

/** One bet in the player's list. Amounts are in the asset's base units. */
export type BetLine = {
  key: string;
  betId: string;
  game?: { slug: string; label: string };
  status: BetStatus;
  asset?: string;
  symbol: string;
  decimals: number;
  stake?: bigint;
  /** Net of the stake, once every amount is known. */
  net?: bigint;
  /** Milliseconds: when it was placed, else when it was last seen. */
  at: number;
  /** A finished bet opens its receipt, an open one its page. */
  href: string;
};

function unsigned(value?: string) {
  if (!value) return undefined;
  try {
    return BigInt(value);
  } catch {
    return undefined;
  }
}

function betStatus(row: Pick<BetRow, "state" | "stake" | "payout" | "refundAmount">) {
  if (row.state !== "finalized") return row.state satisfies BetStatus;
  const net = getCasinoFinancials(row)?.net;
  if (net == null) return "settled";
  return net > 0n ? "won" : net < 0n ? "lost" : "even";
}

export function betLine(
  row: BetRow,
  release?: Pick<SSOTRelease, "assets" | "gamesMeta"> | null
): BetLine {
  const asset = release?.assets.find(
    (item) => item.address.toLowerCase() === row.asset?.toLowerCase()
  );
  const game = release?.gamesMeta?.find(
    (item) => item.gameId.toLowerCase() === row.gameId?.toLowerCase()
  );
  return {
    key: `${row.chainId}:${row.gameHub?.toLowerCase()}:${row.betId}`,
    betId: row.betId,
    ...(game ? { game: { slug: game.slug, label: game.label } } : {}),
    status: betStatus(row),
    asset: row.asset?.toLowerCase(),
    symbol: asset?.symbol ?? "",
    decimals: asset?.decimals ?? 18,
    stake: unsigned(row.stake),
    net: getCasinoFinancials(row)?.net,
    at: row.placedAt ?? row.updatedAt,
    href: isTerminalBetState(row.state)
      ? buildReceiptPath({ betId: row.betId, chainId: row.chainId, gameHub: row.gameHub })
      : `/portfolio/activity/${row.betId}?chainId=${row.chainId}`
  };
}

export function isOpenBet(line: Pick<BetLine, "status">) {
  return line.status === "placed" || line.status === "randomReady";
}

export function inBetFilter(line: Pick<BetLine, "status">, filter: BetFilter) {
  switch (filter) {
    case "all":
      return true;
    case "open":
      return isOpenBet(line);
    case "returned":
      return line.status === "refunded" || line.status === "voided";
    default:
      return line.status === filter;
  }
}
