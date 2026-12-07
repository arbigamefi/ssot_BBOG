"use client";

import * as React from "react";
import type { DomainBet } from "@ssot/ssot";
import type { SSOTSDK } from "@ssot/ssot/sdk";

import { resolvePublicWsRpcUrl } from "../../../app-shell/rpc";
import { isTerminalBetState } from "../../betting/bet-state";
import { isContractRevert } from "./bet-error";
import { betPhase, isOverdue, type BetKnowledge, type RoundPhase } from "./round-phase";

const POLL_MS = 2_000;
/** With the bet's events on a WebSocket, polling only backs them up. */
const BACKUP_POLL_MS = 10_000;
/** A node can be behind the one that took the bet. */
const NOT_FOUND_GRACE_MS = 15_000;
const NUMBER_CHECK_MS = 30_000;

type Watched = {
  betId: bigint;
  bet?: DomainBet;
  phase: RoundPhase;
};

const isNotFound = (error: unknown) =>
  /\bBetNotFound\b/.test(error instanceof Error ? error.message : String(error ?? ""));

/**
 * Calls back on each of the bet's GameHub events. A connection that fails is no loss: the bet is
 * polled too.
 */
function watchEvents(sdk: SSOTSDK, wsUrl: string, betId: bigint, onRoundEvent: () => void) {
  let stopped = false;
  let unwatch: (() => void) | undefined;
  void import("@ssot/ssot/sdk")
    .then(({ watchGameHubRoundEvents }) => {
      if (stopped) return;
      unwatch = watchGameHubRoundEvents({
        release: sdk.release,
        wsUrl,
        betId,
        onRoundEvent,
        onError: () => {}
      });
    })
    .catch(() => {});
  return () => {
    stopped = true;
    unwatch?.();
  };
}

/** Follows a placed bet on chain until it ends. */
export function useRoundWatcher({
  sdk,
  betId,
  onTerminal
}: {
  sdk: SSOTSDK | undefined;
  betId: bigint | undefined;
  onTerminal: (bet: DomainBet) => void;
}) {
  const [watched, setWatched] = React.useState<Watched>();
  // The player's own settlement or refund can learn it before the poll does.
  const known = React.useRef<BetKnowledge & { betId?: bigint; numberCheckedAt?: number }>({});
  const latestOnTerminal = React.useRef(onTerminal);
  latestOnTerminal.current = onTerminal;

  React.useEffect(() => {
    if (!sdk || betId === undefined) return;
    const startedAt = Date.now();
    let stopped = false;
    let polling = false;
    let queued = false;
    if (known.current.betId !== betId) known.current = { betId };

    /** A late number may be in but not booked, and then it cannot be refunded. */
    const checkNumber = async () => {
      const { unbookedNumber, numberCheckedAt = 0 } = known.current;
      const now = Date.now();
      if (unbookedNumber || now - numberCheckedAt < NUMBER_CHECK_MS) return;
      known.current.numberCheckedAt = now;
      const status = await sdk.gameHub.getVoidStatus(betId).catch(() => null);
      if (status && known.current.betId === betId)
        known.current.unbookedNumber = status.resultReceived;
    };

    const read = async () => {
      try {
        const bet = await sdk.gameHub.getBet(betId);
        if (bet.state === "placed" && isOverdue(bet, Date.now())) await checkNumber();
        if (stopped) return;
        if (bet.state === "randomReady") known.current.randomReadyAt ??= Date.now();
        setWatched({ betId, bet, phase: betPhase(bet, known.current, Date.now()) });
        if (!isTerminalBetState(bet.state)) return;
        stop();
        latestOnTerminal.current(bet);
      } catch (error) {
        if (stopped) return;
        const wait = isNotFound(error) && Date.now() - startedAt < NOT_FOUND_GRACE_MS;
        setWatched((current) =>
          wait || (current?.betId === betId && current.bet) ? current : { betId, phase: "failed" }
        );
      }
    };
    const poll = async () => {
      queued = polling;
      if (stopped || polling) return;
      polling = true;
      await read();
      polling = false;
      if (queued) void poll();
    };

    const wsUrl = resolvePublicWsRpcUrl(sdk.release.chainId);
    const unwatch = wsUrl ? watchEvents(sdk, wsUrl, betId, () => void poll()) : undefined;
    const timer = setInterval(() => void poll(), wsUrl ? BACKUP_POLL_MS : POLL_MS);
    const stop = () => {
      stopped = true;
      clearInterval(timer);
      unwatch?.();
    };
    void poll();
    return stop;
  }, [sdk, betId]);

  const current = watched && watched.betId === betId ? watched : undefined;
  // Placed a moment ago: the number is awaited.
  const phase: RoundPhase = betId === undefined ? "idle" : (current?.phase ?? "waiting");

  const settle = async () => {
    if (!sdk || betId === undefined) return;
    const show = (phase: RoundPhase) =>
      setWatched((current) => (current?.betId === betId ? { ...current, phase } : current));
    show("settling");
    const tx = await sdk.gameHub.finalize(betId);
    if (tx.ok) return;
    if (!isContractRevert(tx.error)) return show("settleOffered");
    // Trying again cannot help: the bet waits to be voided.
    known.current = { ...known.current, betId, settlementReverted: true };
    show("unbooked");
  };

  const refund = async () => {
    if (!sdk || betId === undefined) return;
    const tx = await sdk.gameHub.refund(betId);
    // The number came after all.
    if (tx.ok || tx.error?.code !== "REVERT_InvalidRandomReceipt") return;
    known.current = { ...known.current, betId, unbookedNumber: true };
    setWatched((current) =>
      current?.betId === betId ? { ...current, phase: "unbooked" } : current
    );
  };

  return {
    bet: current?.bet,
    phase,
    /** Settles the bet, once nobody else has. */
    settle: phase === "settleOffered" ? settle : undefined,
    /** Takes the stake back, once the number is too late. */
    refund: phase === "refundable" ? refund : undefined
  };
}
