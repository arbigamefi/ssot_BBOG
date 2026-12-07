"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import type { DomainBet } from "@ssot/ssot";
import type { BetRow } from "@ssot/bet-index/types";

import { isCasinoRiskInEnabledForChain } from "../../../config/casino-access";
import { useSSOTSDK } from "../../../ssot/sdk";
import { useRecentBets } from "../../betting/use-recent-bets";
import { useReferralAffiliate } from "../../referral/use-referral-affiliate";
import { betAmountInputToRaw } from "./bet-amount";
import type { Game } from "./game";
import { placeBetInput } from "./place-bet-input";
import { maxStakePerRound } from "./pool-limits";
import {
  usePlayerOpenHolds,
  usePoolSnapshot,
  useWalletBalance,
  type Availability
} from "./pool-reads";
import type { RoundPhase } from "./round-phase";
import { useGameTerms, vrfFeeBudget } from "./use-game-terms";
import { usePlaceBet } from "./use-place-bet";
import { useResult } from "./use-result";
import { useReveal } from "./use-reveal";
import type { RoomSetup } from "./use-room-setup";
import { useRoundWatcher } from "./use-round-watcher";
import { useUnspoiledBalance } from "./use-unspoiled-balance";

const NO_BETS: BetRow[] = [];
const NO_BET_IDS: readonly bigint[] = [];

/**
 * A game room without its looks: the bet on the slip, what it may stake, placing it, following it on
 * chain and showing its result. Every game runs on it, and what is particular to one is its `Game`.
 */
export function useGameRoom<Bet>(game: Game<Bet>, setup: RoomSetup) {
  const { chainId, release, meta, pool } = setup;
  const { poolId, asset } = pool;
  const { sdk, wrongNetwork = false, switchNetwork } = useSSOTSDK();
  const account = sdk?.account;
  const gameHub = sdk?.gameHub;
  const scope = `${chainId}:${account ?? ""}`;

  // The slip.
  const [bet, setBet] = React.useState(game.opening);
  const [stake, setStake] = React.useState("1");
  const [rounds, setRounds] = React.useState(1);
  const perRound = betAmountInputToRaw(stake, asset.decimals);

  // What the chain allows.
  const terms = useGameTerms({ sdk, gameId: meta.gameId, rounds });
  const poolRead = usePoolSnapshot({ sdk, poolId });
  const openHolds = usePlayerOpenHolds({ sdk, poolId, account });
  const [balanceRevision, refreshBalance] = React.useReducer((n: number) => n + 1, 0);
  const balance = useWalletBalance({ sdk, asset: asset.address, refreshKey: balanceRevision });
  const availability: Availability =
    poolRead.status !== "ready"
      ? poolRead.status
      : openHolds.atLimit
        ? "playerLimit"
        : terms.status;

  const affiliate = useReferralAffiliate({ referrer: useSearchParams().get("ref"), account });
  const input = placeBetInput({
    setup,
    game,
    bet,
    perRound,
    rounds,
    houseEdgeBps: terms.config?.houseEdgeBps,
    affiliate
  });
  const { placing, placeBet, lookUp, lookingUp, reset } = usePlaceBet({ sdk, input });
  const place = () => {
    if (availability === "ready" && isCasinoRiskInEnabledForChain(chainId)) void placeBet();
  };

  // The bet that was placed.
  const [ended, setEnded] = React.useState<DomainBet | null>(null);
  const watcher = useRoundWatcher({
    sdk,
    betId: placing.status === "placed" ? placing.betId : undefined,
    onTerminal: setEnded
  });
  const openBet = ended ?? watcher.bet;
  const openBetId = openBet?.betId ?? placing.betId;
  const reveal = useReveal({
    bet: openBet,
    slug: game.slug,
    revealMs: game.revealMs,
    gameHub
  });
  const result = useResult({ bet: ended, hold: !reveal.revealed, gameHub });

  const over = ended != null && reveal.revealed;
  React.useEffect(() => {
    if (over) reset();
  }, [over, reset]);
  const closeResult = () => {
    setEnded(null);
    reset();
  };

  // A number that cannot be booked takes hours or days to settle: the room goes on without the bet.
  const [unbooked, setUnbooked] = React.useState({ scope, betIds: NO_BET_IDS });
  const unbookedBetId = watcher.phase === "unbooked" ? watcher.bet?.betId : undefined;
  React.useEffect(() => {
    if (unbookedBetId === undefined) return;
    setUnbooked((current) => ({
      scope,
      betIds: [...(current.scope === scope ? current.betIds : NO_BET_IDS), unbookedBetId]
    }));
    reset();
  }, [reset, scope, unbookedBetId]);

  // What a result changes is read once the table has shown it, so that nothing tells first.
  const recent = useRecentBets({ gameId: meta.gameId, limit: 12 });
  const { refetch: refetchRecent } = recent;
  const { refresh: refreshPool } = poolRead;
  const { refresh: refreshHolds } = openHolds;
  const secretBetId = openBetId != null && !reveal.revealed ? openBetId : null;
  const revealedBetId = openBetId != null && reveal.revealed ? openBetId : null;
  React.useEffect(() => {
    if (revealedBetId == null) return;
    refreshBalance();
    refreshPool();
    refreshHolds();
    void refetchRecent();
  }, [refetchRecent, refreshHolds, refreshPool, revealedBetId]);
  const unspoiledBalance = useUnspoiledBalance(balance, secretBetId, `${scope}:${asset.address}`);
  const secret = secretBetId?.toString();
  const recentBets = React.useMemo(
    () => (recent.data ?? NO_BETS).filter((row) => row.betId !== secret),
    [recent.data, secret]
  );

  // The stake has left the wallet, or another room has filled the player's limit.
  const sent = placing.status === "mined" || placing.status === "placed";
  const overLimit = placing.error?.code === "PLAYER_OPEN_HOLD_LIMIT";
  React.useEffect(() => {
    if (sent) refreshBalance();
    if (sent || overLimit) refreshHolds();
  }, [overLimit, refreshHolds, sent]);

  const numberIn = openBet?.state === "randomReady" || openBet?.state === "finalized";
  const phase: RoundPhase =
    numberIn && !reveal.revealed
      ? "revealing"
      : ended
        ? "done"
        : ["checking", "signing", "mined"].includes(placing.status)
          ? "placing"
          : watcher.phase;

  return {
    chainId,
    release,
    meta,
    symbol: asset.symbol,
    decimals: asset.decimals,
    account,
    gameHub,
    wrongNetwork,
    switchNetwork,
    /** Disabled for good: the game takes no more bets (ADR-0037 §6). */
    closed: terms.config?.disabled === true,

    bet,
    setBet,
    /** Why the bet cannot be placed yet: nothing is chosen, or everything is. */
    missing: game.missing?.(bet),
    /** The stake per round, as typed and as the chain counts it. */
    stake,
    setStake,
    perRound,
    rounds,
    setRounds,

    /** Until the game's own terms are read, the release's stand in. */
    maxRounds: Math.max(1, terms.config?.maxBetCount ?? meta.maxBetCount),
    houseEdgeBps: terms.config?.houseEdgeBps ?? release.defaultHouseEdgeBps,
    fee: vrfFeeBudget(terms.quote),
    minStake: poolRead.snapshot?.minBetAmount,
    /** The most the house pool takes a round at these odds. */
    poolMaxStake: maxStakePerRound(poolRead.snapshot, game.maxPayout(bet), rounds),
    balance: unspoiledBalance,
    availability,
    refresh: () => {
      refreshPool();
      refreshHolds();
      terms.refresh();
    },

    placing,
    placeBet: place,
    checkTransaction: placing.txHash ? lookUp : undefined,
    checkingTransaction: lookingUp,

    /** A bet is out, or its receipt is still on the slip. */
    busy: ended != null || (placing.status !== "idle" && placing.status !== "failed"),
    phase,
    openBet,
    openBetId,
    settle: watcher.settle,
    refund: watcher.refund,
    stage: reveal.stage,
    finishReveal: reveal.finish,
    outcome: reveal.outcome,
    result,
    playAgain: () => {
      closeResult();
      place();
    },
    closeResult,
    /** Bets placed here whose number cannot be booked. */
    unbooked: unbooked.scope === scope ? unbooked.betIds : NO_BET_IDS,

    recentBets,
    recentBetsStatus: recent.status
  };
}

export type GameRoom<Bet> = ReturnType<typeof useGameRoom<Bet>>;
/** A room of any game. */
export type Room = Omit<GameRoom<unknown>, "bet" | "setBet">;
