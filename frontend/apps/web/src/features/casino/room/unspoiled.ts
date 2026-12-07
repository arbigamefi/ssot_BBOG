"use client";

import * as React from "react";

import type { GameWalletBalance } from "./hooks";

/**
 * The wallet balance a room shows. While a bet is open it may fall (the stake leaves) but never
 * rise: a payout reaches the wallet before the table has shown the number, and would tell first.
 */
export function useUnspoiledBalance(
  balance: GameWalletBalance | null,
  /** The open bet whose result the table has not shown yet, if any. */
  secretBetId: bigint | null,
  /** The wallet and asset the balance is of. */
  scope: string
) {
  const shown = React.useRef<{ scope: string; balance: GameWalletBalance | null }>({
    scope,
    balance
  });
  const last = shown.current;
  const hide =
    secretBetId != null &&
    last.scope === scope &&
    last.balance != null &&
    balance != null &&
    balance.raw > last.balance.raw;
  const next = hide ? last.balance : balance;
  React.useEffect(() => {
    shown.current = { scope, balance: next };
  }, [next, scope]);
  return next;
}
