"use client";

import * as React from "react";
import type { GameConfig, Hex, SSOTSDK } from "@ssot/ssot/sdk";

import { formatUnits } from "../../../lib/units";
import type { Availability } from "./pool-reads";

const TERMS_MS = 20_000;

/** What GameHub asks for a bet now: the game's settings and what the random number costs. */
type Terms = { config?: GameConfig; quote?: bigint };

/** Reads a game's terms for so many rounds, again every 20 seconds. */
export function useGameTerms({
  sdk,
  gameId,
  rounds
}: {
  sdk: SSOTSDK | undefined;
  gameId: Hex;
  rounds: number;
}) {
  const [revision, refresh] = React.useReducer((n: number) => n + 1, 0);
  const [read, setRead] = React.useState<{ for: unknown[]; terms: Terms }>();

  React.useEffect(() => {
    if (!sdk) return;
    let cancelled = false;
    let reading = false;
    const run = async () => {
      if (reading) return;
      reading = true;
      const terms: Terms = {};
      try {
        terms.config = await sdk.gameHub.getGameConfig(gameId);
        // GameHub quotes nothing for a disabled game (ADR-0037 §6), nor past its most rounds.
        if (!terms.config.disabled && rounds >= 1 && rounds <= terms.config.maxBetCount)
          terms.quote = await sdk.gameHub.quoteVRFFee(gameId, rounds);
      } catch {
        // What was not read stays unknown, and no bet can be placed.
      } finally {
        reading = false;
      }
      if (!cancelled) setRead({ for: [sdk, gameId, rounds, revision], terms });
    };
    void run();
    const timer = setInterval(run, TERMS_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sdk, gameId, rounds, revision]);

  // Terms for another wallet, game or number of rounds are never shown, not even for one render.
  const now = [sdk, gameId, rounds, revision];
  const terms = read && now.every((value, i) => value === read.for[i]) ? read.terms : undefined;
  return {
    ...terms,
    status: terms ? termsStatus(terms, rounds) : ("loading" as Availability),
    refresh
  };
}

function termsStatus({ config, quote }: Terms, rounds: number): Availability {
  if (!config) return "gameUnavailable";
  if (rounds < 1 || rounds > config.maxBetCount) return "invalidCount";
  return quote == null ? "gameUnavailable" : "ready";
}

/**
 * What a bet sends for its random number: the quote and half as much again, as the SDK adds it.
 * VRFHub returns what is left, or holds it for the player to claim.
 */
export const vrfFeeBudget = (quote: bigint | undefined) =>
  quote == null ? undefined : quote + quote / 2n;

/** A fee to eight decimals, rounded up so it never says less than is sent. */
export function formatFee(wei: bigint | undefined) {
  if (wei == null) return "—";
  const step = 10n ** 10n;
  const up = ((wei + step - 1n) / step) * step;
  const [whole = "0", fraction = ""] = formatUnits(up, 18).split(".");
  const digits = fraction.slice(0, 8).replace(/0+$/, "");
  return `${whole}${digits ? `.${digits}` : ""} ETH`;
}
