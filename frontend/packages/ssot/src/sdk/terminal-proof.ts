import { getAddress, type Hex } from "viem";
import { extractPlayerPaymentProof, type PlayerPaymentProof } from "@ssot/bet-index/player-payment";
import { getContractAbis } from "../abis/index.mjs";
import { BET_STATE, readBet } from "./bet";
import type { SdkContext } from "./context";
import type { GameHubTerminalProof } from "./types";

const { GameHubAbi } = getContractAbis();

// Terminal transactions are located by logs for this long after the terminal block; storage proves older ones.
const LOOKBACK_SECONDS = 500n;
// One eth_getLogs range within Base's public RPC limit (201 blocks, first and last included).
const CHUNK_BLOCKS = 200n;

type TerminalKind = GameHubTerminalProof["kind"];

const TERMINAL_EVENTS: Record<TerminalKind, string> = {
  settled: "BetFinalized",
  refunded: "BetRefunded",
  voided: "BetVoided"
};

interface TerminalLog {
  blockNumber: bigint;
  logIndex: number;
  transactionHash: Hex;
  args?: { settlementErrorPrefix?: Hex };
}

/**
 * How a bet ended. GameHub's storage proves the amounts; logs and the receipt, when they can be
 * read, add the transaction and how the player was paid.
 */
export async function getTerminalProof(
  context: SdkContext,
  betId: bigint
): Promise<GameHubTerminalProof | null> {
  const proof = await readAmounts(context, betId);
  if (!proof) return null;
  const log = await findTerminalLog(context, betId, proof.kind).catch(() => undefined);
  return withPayment(context, betId, log ? withLocation(proof, log) : proof);
}

async function readAmounts(
  { contracts, read }: SdkContext,
  betId: bigint
): Promise<GameHubTerminalProof | null> {
  const terminal = await read<{
    state: number;
    payoutGross: bigint;
    payoutNet: bigint;
    refundAmount: bigint;
    feeOnPayout: bigint;
    protocolFeeAccrual: bigint;
  }>({
    address: contracts.gameHub,
    abi: GameHubAbi,
    functionName: "getBetTerminal",
    args: [betId]
  });
  const refundAmount = () => BigInt(terminal.refundAmount);
  switch (Number(terminal.state)) {
    case BET_STATE.settled:
      return {
        kind: "settled",
        settlement: {
          payoutGross: BigInt(terminal.payoutGross),
          payoutNet: BigInt(terminal.payoutNet),
          refundAmount: refundAmount(),
          feeOnPayout: BigInt(terminal.feeOnPayout),
          protocolFeeAccrual: BigInt(terminal.protocolFeeAccrual)
        }
      };
    case BET_STATE.refunded:
      return { kind: "refunded", refund: { refundAmount: refundAmount() } };
    // The terminal receipt books the stake as refundAmount with zero payouts (ADR-0037 §7.4).
    case BET_STATE.voided:
      return { kind: "voided", refund: { refundAmount: refundAmount() } };
    default:
      return null;
  }
}

/**
 * The latest terminal event of a recent terminal. `resolvedAt` is the terminal block's timestamp, and Base can
 * give several blocks one timestamp, so chunks go back from the latest block until one starts before that second.
 * A terminal older than the lookback window is not searched.
 */
async function findTerminalLog(
  context: SdkContext,
  betId: bigint,
  kind: TerminalKind
): Promise<TerminalLog | undefined> {
  const { publicClient, release } = context;
  const [latest, bet] = await Promise.all([publicClient.getBlock(), readBet(context, betId)]);
  if (latest.number == null) return undefined;
  const resolvedAt = BigInt(bet?.resolvedAt ?? 0);
  const windowStart = latest.timestamp - LOOKBACK_SECONDS;
  if (resolvedAt !== 0n && resolvedAt < windowStart) return undefined;
  const earliest = resolvedAt > windowStart ? resolvedAt : windowStart;
  const releaseBlock = BigInt(release.meta?.blockNumber ?? 0);
  let toBlock = latest.number;
  while (toBlock >= releaseBlock) {
    const start = toBlock + 1n - CHUNK_BLOCKS;
    const fromBlock = start > releaseBlock ? start : releaseBlock;
    const log = await latestLogInRange(context, { betId, kind, fromBlock, toBlock });
    if (log) return log;
    if (fromBlock === releaseBlock) return undefined;
    const first = await publicClient.getBlock({ blockNumber: fromBlock });
    if (first.timestamp < earliest) return undefined;
    toBlock = fromBlock - 1n;
  }
  return undefined;
}

async function latestLogInRange(
  { contracts, publicClient }: SdkContext,
  range: { betId: bigint; kind: TerminalKind; fromBlock: bigint; toBlock: bigint }
): Promise<TerminalLog | undefined> {
  const logs = (await publicClient.getContractEvents({
    address: contracts.gameHub,
    abi: GameHubAbi,
    eventName: TERMINAL_EVENTS[range.kind],
    fromBlock: range.fromBlock,
    toBlock: range.toBlock,
    args: { positionId: range.betId }
  })) as unknown as TerminalLog[];
  return [...logs].sort(
    (a, b) => Number(b.blockNumber - a.blockNumber) || b.logIndex - a.logIndex
  )[0];
}

function withLocation(proof: GameHubTerminalProof, log: TerminalLog): GameHubTerminalProof {
  const location = { txHash: log.transactionHash, blockNumber: log.blockNumber };
  if (proof.kind === "settled")
    return { ...proof, settlement: { ...proof.settlement, ...location } };
  if (proof.kind === "refunded") return { ...proof, refund: { ...proof.refund, ...location } };
  const prefix = log.args?.settlementErrorPrefix;
  return {
    ...proof,
    refund: { ...proof.refund, ...location, ...(prefix ? { settlementErrorPrefix: prefix } : {}) }
  };
}

async function withPayment(
  context: SdkContext,
  betId: bigint,
  proof: GameHubTerminalProof
): Promise<GameHubTerminalProof> {
  const payment = await readPayment(context, betId, proof);
  return proof.kind === "settled"
    ? { ...proof, settlement: { ...proof.settlement, payment } }
    : { ...proof, refund: { ...proof.refund, payment } };
}

/** How the amount reached the player, from the terminal receipt alone: never inferred from balances. */
async function readPayment(
  context: SdkContext,
  betId: bigint,
  proof: GameHubTerminalProof
): Promise<PlayerPaymentProof> {
  const { txHash, blockNumber } = proof.kind === "settled" ? proof.settlement : proof.refund;
  const amount = amountPaid(proof);
  if (amount == null) return { status: "unknown" };
  const unknown: PlayerPaymentProof = { status: "unknown", amount: amount.toString() };
  if (!txHash) return unknown;
  try {
    const [receipt, bet] = await Promise.all([
      context.publicClient.getTransactionReceipt({ hash: txHash }),
      readBet(context, betId, blockNumber)
    ]);
    if (receipt.status !== "success") return unknown;
    if (blockNumber != null && receipt.blockNumber !== blockNumber) return unknown;
    return extractPlayerPaymentProof({
      logs: receipt.logs,
      bank: getAddress(bet.bank),
      asset: getAddress(bet.asset),
      player: getAddress(bet.player),
      betId,
      amount
    });
  } catch {
    return unknown;
  }
}

function amountPaid(proof: GameHubTerminalProof): bigint | undefined {
  if (proof.kind !== "settled") return proof.refund.refundAmount;
  const { payoutNet, refundAmount } = proof.settlement;
  return payoutNet == null || refundAmount == null ? undefined : payoutNet + refundAmount;
}
