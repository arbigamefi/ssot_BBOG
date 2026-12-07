"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { DomainBet } from "@ssot/ssot";

import { requestWalletConnect } from "../../../app-shell/wallet-connect-events";
import { useCasinoPoolAssetSelection } from "../../assets/useCasinoPoolAssetSelection";
import type { RecentBetRow } from "../../betting/recent-bets";
import { useRecentBets } from "../../betting/useRecentBets";
import { useReferralAffiliate } from "../../referral/useReferralAffiliate";
import { useRelease } from "../../../ssot/release/ReleaseProvider";
import { useSSOTRuntime } from "../../../ssot/runtime";
import { useSSOTSDK } from "../../../ssot/sdk";
import { useGameWalletBalance, usePlayerOpenHolds, usePoolSnapshot } from "./hooks";
import { toGameMeta } from "./model";
import { readCasinoOutcome, type CasinoOutcome } from "./outcome";
import { celebrate } from "../table-room/table-model";
import {
  calculateGameWinChance,
  type BaccaratSide,
  type CoinSide,
  type PlinkoRisk,
  type ReserveSelection,
  type SicBoKind
} from "./params";
import { clampDiceTarget, type DiceDirection } from "./payouts";
import { derivePlaceBetButtonPhase } from "./place-bet-phase";
import { deriveGameRoomLimits, deriveGameRoomPricing } from "./presentation";
import { useGameResolutionEffect, type CasinoRoundResult } from "./resolution";
import { useUnspoiledBalance } from "./unspoiled";
import { useCasinoRound } from "./use-casino-round";
import { useStageReveal } from "./use-stage-reveal";

/** How often, and how many times, the room reads a bet's number before it gives up revealing it. */
const OUTCOME_RETRY_MS = 1_500;
const OUTCOME_READS = 5;
const NO_BETS: RecentBetRow[] = [];

/** Splits the room's wallet-transaction lock from the stage's waiting animation. */
export function getCasinoRoomPendingStates({
  isLocalPending,
  isTransactionActive,
  isOutcomeTracking,
  hasStageReveal,
  hasCasinoOutcome,
  isResultVisible = false
}: {
  isLocalPending: boolean;
  isTransactionActive: boolean;
  isOutcomeTracking: boolean;
  hasStageReveal: boolean;
  hasCasinoOutcome: boolean;
  isResultVisible?: boolean;
}) {
  const isRoundInputLocked =
    isLocalPending || isTransactionActive || isOutcomeTracking || hasStageReveal || isResultVisible;

  return {
    isBetPanelPending: isRoundInputLocked,
    isStagePending: isOutcomeTracking && !hasStageReveal && !hasCasinoOutcome
  };
}

/**
 * One game room's controller: the selection, the round (quote, plan, place, watch, settle or
 * refund), the pool and its limits, the outcome read and the stage reveal. A room renders from it
 * and never changes the bet flow.
 */
export function useGameRoom(slug: string) {
  const t = useTranslations();
  const searchParams = useSearchParams();
  const { release, chainId } = useRelease();
  const { sdk, wrongNetwork, switchNetwork } = useSSOTSDK();
  const game = React.useMemo(() => {
    const found = release?.gamesMeta?.find((item: any) => item.slug === slug);
    return found ? toGameMeta(found) : null;
  }, [release?.gamesMeta, slug]);
  const assetSelection = useCasinoPoolAssetSelection();
  const casinoPoolAsset = assetSelection.selectedContext;

  const recentBetsQuery = useRecentBets({
    enabled: Boolean(game?.gameId),
    errorMessage: t("app.errors.recentBetsFailed"),
    gameId: game?.gameId,
    limit: 12
  });
  const refetchRecentBets = recentBetsQuery.refetch;
  const indexedBets = recentBetsQuery.data ?? NO_BETS;
  const recentBetsStatus: "loading" | "error" | "ready" = recentBetsQuery.isPending
    ? "loading"
    : recentBetsQuery.isError
      ? "error"
      : "ready";

  const [betAmount, setBetAmount] = React.useState("1");
  const [isPending, setIsPending] = React.useState(false);
  const [showResult, setShowResult] = React.useState(false);
  const [terminalBet, setTerminalBet] = React.useState<DomainBet | null>(null);
  const [resultProof, setResultProof] = React.useState<CasinoRoundResult | null>(null);
  const [casinoOutcome, setCasinoOutcome] = React.useState<CasinoOutcome | null>(null);
  const { stageReveal, startStageReveal, completeStageReveal, clearStageReveal } = useStageReveal();
  // The bet the table has begun to reveal, and the last one it has shown (or could not show). Bet
  // ids are never reused, so neither is cleared.
  const revealStartedRef = React.useRef<bigint | null>(null);
  const [revealedBetId, setRevealedBetId] = React.useState<bigint | null>(null);
  const outcomeReadKeyRef = React.useRef<string | null>(null);

  React.useEffect(
    () => () => {
      outcomeReadKeyRef.current = null;
    },
    []
  );

  const [diceTarget, setDiceTarget] = React.useState<number>(50);
  const [diceDirection, setDiceDirection] = React.useState<DiceDirection>("under");
  const [coinSide, setCoinSide] = React.useState<CoinSide>("HEADS");
  // The roulette table opens with a chip on red, ready to play.
  const [rouletteSpots, setRouletteSpots] = React.useState<string[]>(["RED"]);
  const [kenoSpots, setKenoSpots] = React.useState<number[]>([]);
  const [plinkoRisk, setPlinkoRisk] = React.useState<PlinkoRisk>("medium");
  const [baccaratSide, setBaccaratSide] = React.useState<BaccaratSide>("player");
  const [sicBoKind, setSicBoKind] = React.useState<SicBoKind>("small");
  const [sicBoValue, setSicBoValue] = React.useState<number>(0);

  const [betCount, setBetCount] = React.useState<number>(1);
  const [stopGain, setStopGain] = React.useState<number>(0);
  const [stopLoss, setStopLoss] = React.useState<number>(0);
  const [walletBalanceRefreshKey, refreshWalletBalance] = React.useReducer((value) => value + 1, 0);

  const readBalance = useGameWalletBalance({
    sdk,
    asset: casinoPoolAsset?.asset,
    refreshKey: walletBalanceRefreshKey
  });
  const poolRead = usePoolSnapshot({ sdk, poolId: assetSelection.poolId });
  const poolSnapshot = poolRead.snapshot;
  // ADR-0037 §5: at most two open bets per player and pool, checked before any wallet prompt.
  const openHolds = usePlayerOpenHolds({
    sdk,
    poolId: assetSelection.poolId,
    account: sdk?.account
  });
  const refreshOpenHolds = openHolds.refresh;
  const poolAvailability =
    poolRead.status === "ready" && openHolds.atLimit ? "playerLimit" : poolRead.status;
  const openBets = openHolds.holds ? Number(openHolds.holds.open) : undefined;
  const referrerParam = searchParams.get("ref");
  const referralAffiliate = useReferralAffiliate({
    referrer: referrerParam,
    account: sdk?.account
  });

  const openConnectModal = React.useCallback(() => requestWalletConnect(), []);
  const { db } = useSSOTRuntime();
  const handleRoundTerminal = React.useCallback(
    (bet: DomainBet) => {
      setIsPending(false);
      setTerminalBet(bet);
      refreshOpenHolds();
      // A refunded or voided bet has no number to show; a settled one is shown on the table first.
      if (bet.state !== "finalized") setRevealedBetId(bet.betId);
    },
    [refreshOpenHolds]
  );
  // What changed with the result is read once the table has shown it, so nothing tells first.
  const refreshPool = poolRead.refresh;
  React.useEffect(() => {
    if (revealedBetId == null) return;
    refreshWalletBalance();
    refreshPool();
    refreshOpenHolds();
    void refetchRecentBets?.();
  }, [refetchRecentBets, refreshOpenHolds, refreshPool, revealedBetId]);
  const handleRoundStart = React.useCallback(() => {
    clearStageReveal();
    outcomeReadKeyRef.current = null;
    setTerminalBet(null);
    setResultProof(null);
    setCasinoOutcome(null);
  }, [clearStageReveal]);
  const handleRoundReset = React.useCallback(() => {
    clearStageReveal();
    outcomeReadKeyRef.current = null;
    setShowResult(false);
    setTerminalBet(null);
    setResultProof(null);
    setCasinoOutcome(null);
  }, [clearStageReveal]);
  const handleResultClose = React.useCallback(() => {
    clearStageReveal();
    setShowResult(false);
    setResultProof(null);
    setCasinoOutcome(null);
  }, [clearStageReveal]);

  const selection: ReserveSelection = {
    slug: game?.slug ?? slug,
    diceTarget,
    diceDirection,
    rouletteSpots,
    kenoSpots,
    plinkoRisk,
    baccaratSide,
    sicBoKind,
    sicBoValue
  };
  // B2: Accurate win-chance using proper math per game module
  const winChance = game ? calculateGameWinChance(selection) : 0;

  const changeSicBo = React.useCallback((kind: SicBoKind, value: number) => {
    setSicBoKind(kind);
    setSicBoValue(value);
  }, []);
  const changeDiceDirection = React.useCallback((direction: DiceDirection) => {
    setDiceDirection(direction);
    setDiceTarget((target) => clampDiceTarget(direction, target));
  }, []);
  const changeDiceTarget = React.useCallback(
    (target: number) => setDiceTarget(clampDiceTarget(diceDirection, target)),
    [diceDirection]
  );

  const casinoRound = useCasinoRound({
    poolAvailability,
    openBets,
    sdk,
    release,
    game,
    winChance,
    openConnectModal,
    betAmount,
    betCount,
    stopGain,
    stopLoss,
    diceTarget,
    diceDirection,
    coinSide,
    rouletteSpots,
    kenoSpots,
    plinkoRisk,
    baccaratSide,
    sicBoKind,
    sicBoValue,
    poolId: assetSelection.poolId,
    affiliate: referralAffiliate,
    onRoundStart: handleRoundStart,
    onRoundTerminal: handleRoundTerminal,
    onRoundReset: handleRoundReset
  });
  const { state, reset, placeBet } = casinoRound;
  const secretBetId =
    casinoRound.activeBetId != null && casinoRound.activeBetId !== revealedBetId
      ? casinoRound.activeBetId
      : null;
  const walletBalance = useUnspoiledBalance(
    readBalance,
    secretBetId,
    `${sdk?.account ?? ""}:${casinoPoolAsset?.asset.address ?? ""}`
  );
  const secret = secretBetId?.toString();
  const recentBets = React.useMemo(
    () => (secret == null ? indexedBets : indexedBets.filter((bet) => bet.betId !== secret)),
    [indexedBets, secret]
  );

  React.useEffect(() => {
    if (state.status === "mined" || state.status === "reconciled") {
      refreshWalletBalance();
      refreshOpenHolds();
    }
  }, [refreshOpenHolds, refreshWalletBalance, state.status]);
  // Another tab or room may have filled the cap since the last read.
  const stepperErrorCode = state.error?.code;
  React.useEffect(() => {
    if (stepperErrorCode === "PLAYER_OPEN_HOLD_LIMIT") refreshOpenHolds();
  }, [refreshOpenHolds, stepperErrorCode]);

  const placeBetButtonPhase = derivePlaceBetButtonPhase({
    roundPhase: casinoRound.roundPhase,
    activeBetState: casinoRound.activeBet?.state,
    activeBetId: casinoRound.activeBet?.betId,
    stageReveal,
    revealedBetId
  });
  const { isBetPanelPending, isStagePending } = getCasinoRoomPendingStates({
    isLocalPending: isPending,
    isTransactionActive: casinoRound.isTransactionActive,
    isOutcomeTracking: casinoRound.isRoundAnimating || placeBetButtonPhase === "revealing",
    hasStageReveal: Boolean(stageReveal),
    hasCasinoOutcome: Boolean(casinoOutcome),
    isResultVisible: showResult
  });

  useGameResolutionEffect({
    terminalBet,
    hold: terminalBet != null && terminalBet.betId !== revealedBetId,
    recentBets: indexedBets,
    db,
    gameHub: sdk?.gameHub,
    setIsPending,
    setShowResult,
    setResultProof,
    reset
  });

  // "Play again": by the time the result is shown the stepper has already been reset to idle
  // (useGameResolutionEffect resets it when the terminal bet arrives), so we fully re-initialise the
  // round UI (clears terminalBet, the reveal/outcome refs, stage state) and place one fresh bet. This
  // is a single synchronous action with no pending flag, so it cannot re-fire on the next
  // settlement. If the stepper were somehow still settled, placeBet() would instead just reset to a
  // ready round — never an unintended auto-bet.
  const handleResultPlayAgain = React.useCallback(() => {
    handleRoundReset();
    void placeBet();
  }, [handleRoundReset, placeBet]);

  React.useEffect(() => {
    const activeBet = casinoRound.activeBet;
    const current = terminalBet ?? activeBet;
    const bet = current?.state === "randomReady" || current?.state === "finalized" ? current : null;

    if (!bet || !game) {
      if (!terminalBet) setCasinoOutcome(null);
      return;
    }

    const outcomeReadKey = `${game.slug}:${bet.betId.toString()}`;
    if (outcomeReadKeyRef.current === outcomeReadKey) return;
    outcomeReadKeyRef.current = outcomeReadKey;

    const read = async (attempt: number): Promise<void> => {
      const outcome = await readCasinoOutcome({ gameHub: sdk?.gameHub, bet, gameSlug: game.slug });
      if (outcomeReadKeyRef.current !== outcomeReadKey) return;
      if (outcome) {
        setCasinoOutcome(outcome);
        if (revealStartedRef.current === bet.betId) return;
        revealStartedRef.current = bet.betId;
        startStageReveal(bet.betId, game.slug, bet.betCount, celebrate(outcome) != null);
        return;
      }
      if (attempt < OUTCOME_READS) {
        await new Promise((resolve) => setTimeout(resolve, OUTCOME_RETRY_MS));
        if (outcomeReadKeyRef.current === outcomeReadKey) return read(attempt + 1);
        return;
      }
      // The number cannot be read: show the result without its reveal.
      setRevealedBetId(bet.betId);
    };
    void read(1);
  }, [casinoRound.activeBet, game, sdk?.gameHub, startStageReveal, terminalBet]);

  const shownBetId = stageReveal?.phase === "revealed" ? stageReveal.betId : null;
  React.useEffect(() => {
    if (shownBetId != null) setRevealedBetId(shownBetId);
  }, [shownBetId]);

  const houseEdgeBps = casinoRound.houseEdgeBps;
  const assetDecimals = casinoPoolAsset?.asset.decimals ?? 0;
  const assetSymbol = casinoPoolAsset?.asset.symbol ?? "";
  const pricing = deriveGameRoomPricing({ selection, houseEdgeBps, betAmount });
  // Live limits derived from the selected pool's free liquidity (chain-read, verifiable).
  const limits = deriveGameRoomLimits({
    poolSnapshot,
    reserveRatio: pricing.reserveRatio,
    betCount,
    assetDecimals,
    assetSymbol
  });
  return {
    game,
    release,
    chainId,
    sdk,
    wrongNetwork,
    switchNetwork,
    assetSelection,
    casinoPoolAsset,
    assetDecimals,
    assetSymbol,
    recentBets,
    recentBetsStatus,
    walletBalance,
    poolSnapshot,
    openBets,
    refreshPool: () => {
      poolRead.refresh();
      refreshOpenHolds();
      casinoRound.refreshGame();
    },
    betAmount,
    setBetAmount,
    betCount,
    setBetCount,
    stopGain,
    setStopGain,
    stopLoss,
    setStopLoss,
    diceTarget,
    diceDirection,
    changeDiceTarget,
    changeDiceDirection,
    coinSide,
    setCoinSide,
    rouletteSpots,
    setRouletteSpots,
    kenoSpots,
    setKenoSpots,
    plinkoRisk,
    setPlinkoRisk,
    baccaratSide,
    setBaccaratSide,
    sicBoKind,
    sicBoValue,
    changeSicBo,
    winChance,
    casinoRound,
    houseEdgeBps,
    pricing,
    limits,
    placeBetButtonPhase,
    isBetPanelPending,
    isStagePending,
    stageReveal,
    completeStageReveal,
    showResult,
    terminalBet,
    resultProof,
    casinoOutcome,
    handleResultClose,
    handleResultPlayAgain
  };
}

export type GameRoom = ReturnType<typeof useGameRoom>;
