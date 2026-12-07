import type { Address } from "viem";
import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import type { IndexWriter } from "./index-writer.js";
import type { Recovery } from "./recovery.js";
import type { BetRead, FinalizeOutcome, KeeperEvent } from "./types.js";
import {
  attemptVoid,
  checkVoidGasLimit,
  compareVoidCandidates,
  voidEligibleAt,
  type VoidAttemptOutcome,
  type VoidCandidate,
  type VoidParameters
} from "./void.js";

/**
 * Void executor: the operator's keeper attempts every eligible bet in VRF request order, in
 * consecutive blocks, and publishes the results (ADR-0037 §7.3 operating rule 3).
 */
export function createVoidExecutor(ctx: KeeperContext, index: IndexWriter, recovery: Recovery) {
  const { config, contracts, health, logger, publicClient, queue } = ctx;
  /** Received results whose settlement reverts, by bet ID. */
  const candidates = new Map<string, VoidCandidate>();
  let parameters: VoidParameters | undefined;
  let passRunning = false;
  let passRequested = false;
  let waitingLogged = false;

  /** Reads the GameHub void constants once and checks KEEPER_VOID_GAS_LIMIT against them. */
  async function requireParameters() {
    if (parameters) return parameters;
    const read = await contracts.readVoidParameters();
    checkVoidGasLimit(config.voidGasLimit, read);
    parameters = read;
    logger.info("casino.void.parameters", {
      voidDelay: read.voidDelay.toString(),
      publicVoidDelay: read.publicVoidDelay.toString(),
      settlementGas: read.settlementGas.toString(),
      reserveGas: read.reserveGas.toString(),
      callOverhead: read.callOverhead.toString(),
      gasLimit: config.voidGasLimit.toString()
    });
    return read;
  }

  function publish(chainTime?: bigint) {
    ctx.writeHealth(
      health.recordVoidCandidates(
        [...candidates.values()].sort(compareVoidCandidates).map((candidate) => ({
          betId: candidate.betId.toString(),
          bank: candidate.bank,
          vrfRequestedAt: candidate.vrfRequestedAt.toString(),
          receivedAt: candidate.receivedAt.toString(),
          receivedFrom: candidate.receivedFrom,
          eligibleAt: candidate.eligibleAt.toString(),
          // Time only moves forward and a void window only moves eligibility earlier.
          eligible: candidate.eligibleSeenAt != null,
          reason: candidate.reason
        })),
        queue.size,
        chainTime
      )
    );
  }

  /**
   * When the result was received: the block of the ResultReceived or BetRandomReady event that queued
   * the bet. Without one, the VRF request time stands in; it can only make the age larger.
   */
  async function resolveReceivedAt(
    previous: VoidCandidate | undefined,
    event: KeeperEvent,
    vrfRequestedAt: bigint
  ): Promise<Pick<VoidCandidate, "receivedAt" | "receivedFrom">> {
    if (previous?.receivedFrom === "result") return previous;
    if (event.resultBlockNumber != null) {
      try {
        const block = await publicClient.getBlock({ blockNumber: event.resultBlockNumber });
        return { receivedAt: block.timestamp, receivedFrom: "result" };
      } catch {
        // The request time stands in until a later check reads the block.
      }
    }
    return { receivedAt: vrfRequestedAt, receivedFrom: "request" };
  }

  /**
   * finalizeIfReady found that the settlement of a received result reverts. The bet becomes (or stays)
   * a void candidate; the answer tells the queue when voidBet becomes allowed.
   */
  async function assess(bet: BetRead, reason: string, event: KeeperEvent) {
    const { bank, betId, vrfRequestedAt } = bet;
    const voidParameters = await requireParameters();
    if (vrfRequestedAt == null || !bank)
      throw new Error("Void eligibility needs the bet's Bank and VRF request time");
    const [cohortEnd, chainTime] = await Promise.all([
      contracts.readVoidCohortEnd(bank),
      contracts.readChainTime()
    ]);
    const eligibleAt = voidEligibleAt(vrfRequestedAt, cohortEnd, voidParameters);
    const eligible = eligibleAt <= chainTime;
    const key = betId.toString();
    const previous = candidates.get(key);
    const { receivedAt, receivedFrom } = await resolveReceivedAt(previous, event, vrfRequestedAt);
    const changed =
      !previous ||
      previous.eligibleAt !== eligibleAt ||
      (eligible && previous.eligibleSeenAt == null);
    const facts = { betId, bank, vrfRequestedAt, eligibleAt, reason, receivedAt, receivedFrom };
    // Updated in place: a void pass may hold this candidate while the queue rechecks the bet.
    const candidate: VoidCandidate = previous ? Object.assign(previous, facts) : facts;
    if (eligible) candidate.eligibleSeenAt ??= Date.now();
    candidates.set(key, candidate);
    if (changed)
      logger.warn("casino.void.candidate", {
        betId: key,
        bank,
        vrfRequestedAt: vrfRequestedAt.toString(),
        eligibleAt: eligibleAt.toString(),
        chainTime: chainTime.toString(),
        receivedAt: receivedAt.toString(),
        receivedFrom,
        eligible,
        reason
      });
    publish(chainTime);
    if (eligible) requestPass();
    return { eligibleAt, chainTime };
  }

  /** Rereads each candidate's eligibility; one read per Bank, as a void window moves its whole cohort. */
  async function refreshEligibility(voidParameters: VoidParameters, chainTime: bigint) {
    const cohortEnds = new Map<string, bigint>();
    const cohortEndOf = async (bank: Address) => {
      const key = bank.toLowerCase();
      const cohortEnd = cohortEnds.get(key) ?? (await contracts.readVoidCohortEnd(bank));
      cohortEnds.set(key, cohortEnd);
      return cohortEnd;
    };
    for (const candidate of candidates.values()) {
      const cohortEnd = await cohortEndOf(candidate.bank);
      candidate.eligibleAt = voidEligibleAt(candidate.vrfRequestedAt, cohortEnd, voidParameters);
      if (candidate.eligibleAt <= chainTime) candidate.eligibleSeenAt ??= Date.now();
    }
    publish(chainTime);
  }

  /** Attempts one bet under the write lock: "stop" ends the pass, "skip" moves on. */
  function attempt(betId: bigint) {
    return ctx.withWriteLock(async () => {
      // The queue may have closed the candidate, or updated it, while this pass waited.
      const candidate = candidates.get(betId.toString());
      if (ctx.stopped || !candidate) return "skip";
      // A backup leaves each newly eligible bet to the primary for its configured delay.
      if (
        config.role === "backup" &&
        Date.now() - (candidate.eligibleSeenAt ?? Date.now()) < config.backupDelayMs
      )
        return "stop";
      // Bet IDs follow VRF request time: a lower bet never examined may belong first.
      if (queue.hasUnexaminedBefore(betId)) return "stop";
      const outcome = await attemptVoid(candidate, {
        gameHub: config.gameHub,
        gasLimit: config.voidGasLimit,
        readBet: contracts.readBet,
        readRequest: contracts.readRequest,
        simulateFinalize: contracts.simulateFinalize,
        simulateVoid: contracts.simulateVoid,
        writeVoid: contracts.writeVoid,
        waitVoidReceipt: contracts.waitForReceipt,
        materializeReceipt: index.writeTerminalBet,
        logger
      });
      return { candidate, outcome };
    });
  }

  function recordOutcome(candidate: VoidCandidate, outcome: VoidAttemptOutcome) {
    const betId = candidate.betId.toString();
    if (outcome.kind === "notEligible") {
      candidate.eligibleAt = outcome.eligibleAt;
      candidate.eligibleSeenAt = undefined;
    } else if (outcome.kind === "failed") {
      logger.error("casino.void.failed", { betId, error: outcome.reason, txHash: outcome.txHash });
    } else if (outcome.kind === "configurationError") {
      logger.error("casino.void.configuration_error", { betId, error: outcome.reason });
    } else {
      candidates.delete(betId);
      if (outcome.kind === "bookable") logger.info("casino.void.bookable", { betId });
      if (outcome.kind === "dropped")
        logger.info("casino.void.dropped", { betId, reason: outcome.reason });
      // Reconcile the queued bet now: it is terminal, or back on the normal finalize path.
      ctx.enqueue({ source: "void", betId: candidate.betId, receivedAt: Date.now() });
    }
    ctx.writeHealth(health.recordVoidOutcome(candidate.betId, outcome, queue.size));
    publish();
  }

  async function pass() {
    if (candidates.size === 0) return;
    const voidParameters = await requireParameters();
    const chainTime = await contracts.readChainTime();
    await refreshEligibility(voidParameters, chainTime);
    if (!recovery.checkComplete()) {
      if (!waitingLogged)
        logger.info("casino.void.waiting_for_startup_recovery", recovery.progress());
      waitingLogged = true;
      return;
    }
    const eligible = [...candidates.values()]
      .filter((candidate) => candidate.eligibleAt <= chainTime)
      .sort(compareVoidCandidates);
    for (const { betId } of eligible) {
      if (ctx.stopped) return;
      const result = await attempt(betId);
      if (result === "stop") return;
      if (result === "skip") continue;
      recordOutcome(result.candidate, result.outcome);
      if (result.outcome.kind === "configurationError") return;
    }
  }

  async function runPasses() {
    passRunning = true;
    try {
      while (passRequested && !ctx.stopped) {
        passRequested = false;
        try {
          await pass();
          ctx.writeHealth(health.recordVoidPass(undefined, queue.size));
        } catch (error) {
          const description = describeError(error);
          logger.error("casino.void.pass_failed", { error: description });
          ctx.writeHealth(health.recordVoidPass(description, queue.size));
        }
      }
    } finally {
      passRunning = false;
    }
  }

  function requestPass() {
    passRequested = true;
    if (passRunning || ctx.stopped) return;
    void ctx.track(runPasses());
  }

  return {
    assess,
    requireParameters,

    /** Startup recovery finished: candidates found meanwhile may be voided now. */
    wake() {
      if (candidates.size > 0) requestPass();
    },

    /** A queue outcome other than an unbookable deferral shows the bet left the void executor. */
    settle(betId: bigint, outcome: FinalizeOutcome) {
      if (outcome.kind === "failed") return;
      if (outcome.kind === "deferred" && outcome.voidEligibleAt != null) return;
      if (!candidates.delete(betId.toString())) return;
      publish();
      ctx.writeHealth(health.recordVoidCandidateClosed(betId, queue.size));
    }
  };
}

export type VoidExecutor = ReturnType<typeof createVoidExecutor>;
