"use client";

import * as React from "react";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { usePlayerBets } from "../betting/use-player-bets";
import { betLine } from "./bet-line";

/** The connected wallet's bets on this chain, newest first. */
export function usePlayerBetLines(limit: number) {
  const { release } = useRelease();
  const { sdk } = useSSOTSDK();
  const bets = usePlayerBets({ limit, player: sdk?.account });
  const lines = React.useMemo(
    () => (bets.data ?? []).map((row) => betLine(row, release)),
    [bets.data, release]
  );
  return { lines, loading: bets.isLoading, failed: Boolean(bets.error) };
}
