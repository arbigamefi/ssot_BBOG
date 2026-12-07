import { getAddress, type Hex, type TransactionReceipt } from "viem";
import { ERC20_ABI } from "../abis/erc20";
import { getContractAbis } from "../abis/index.mjs";
import { allowanceNotConfirmed, CONFIRMATION_DELAY_MS, sleep, waitForAllowance } from "./approval";
import { notSent, type SdkContext } from "./context";
import { toDomainError } from "./errors";
import type {
  ExecutePlanResult,
  PlaceBetPlan,
  ReconcilePlaceBetTxResult,
  TxResult,
  TxStep
} from "./types";

const { BankAbi, GameHubAbi } = getContractAbis();

/** GameHub passes a Bank's revert through, so its calls decode with both contracts' errors. */
export const GAME_HUB_CALL_ABI = [
  ...GameHubAbi,
  ...BankAbi.filter((item) => item.type === "error")
];

type Stage = (stage: "approve" | "placeBet") => void;

/** Sends a planned bet: the approval when the plan has one, then placeBet. */
export async function executePlan(
  context: SdkContext,
  plan: PlaceBetPlan,
  onStage?: Stage
): Promise<ExecutePlanResult> {
  const signer = context.wallet();
  if ("error" in signer) return { placeBetTx: notSent(signer.error) };

  const approve = plan.steps.find((step) => step.type === "approve");
  let approveTx: TxResult | undefined;
  if (approve) {
    approveTx = await sendApproval(context, approve, onStage);
    if (!approveTx.ok) return { approveTx, placeBetTx: { ...approveTx, txHash: "0x0" } };
    const spender = getAddress(approve.spender);
    const confirmed = await waitForAllowance(
      context,
      { token: getAddress(approve.token), owner: signer.account, spender },
      approve.amount
    );
    if (!confirmed.ok)
      return {
        approveTx,
        placeBetTx: notSent({
          ...allowanceNotConfirmed({
            action: "place the bet",
            required: approve.amount,
            observed: confirmed.observed,
            spender
          }),
          details: {
            chainId: plan.chainId,
            action: "PLACE_BET",
            phase: "allowance",
            transactionSubmitted: false,
            approvalTxHash: approveTx.txHash
          }
        })
      };
  }

  const place = plan.steps.find((step) => step.type === "placeBet");
  if (!place)
    return {
      approveTx,
      placeBetTx: notSent({
        code: "NO_PLACE_BET_STEP",
        message: "No placeBet step in plan.",
        severity: "error"
      })
    };

  let placeBetTx = await sendBet(context, plan, place, onStage);
  // A load-balanced RPC can simulate on a node that has not seen the mined approval. Only that
  // read-only failure is tried again, never a wallet request.
  if (
    approveTx &&
    lacksAllowance(placeBetTx) &&
    placeBetTx.error?.details?.phase === "simulation"
  ) {
    await sleep(CONFIRMATION_DELAY_MS);
    placeBetTx = await sendBet(context, plan, place, onStage);
  }
  if (!placeBetTx.ok)
    return {
      approveTx,
      placeBetTx: approveTx ? afterApproval(placeBetTx, approveTx) : placeBetTx
    };

  let betId: bigint | undefined;
  try {
    betId = placedBetId(
      context,
      await context.publicClient.getTransactionReceipt({ hash: placeBetTx.txHash })
    );
  } catch {
    // The bet is placed; reconcilePlaceBetTx finds its number later.
  }
  return { approveTx, placeBetTx, betId };
}

/** The bet a placeBet transaction made, read from its receipt. */
export async function reconcilePlaceBetTx(
  context: SdkContext,
  txHash: Hex
): Promise<ReconcilePlaceBetTxResult> {
  if (!txHash || txHash === "0x0")
    return {
      ok: false,
      error: {
        code: "BAD_TX_HASH",
        message: "Invalid txHash for reconciliation.",
        severity: "error"
      }
    };
  try {
    const receipt = await context.publicClient.getTransactionReceipt({ hash: txHash });
    if (receipt.status === "reverted")
      return {
        ok: false,
        error: {
          code: "TX_REVERTED",
          message: "Transaction reverted on chain.",
          severity: "error",
          details: { chainId: context.release.chainId, action: "PLACE_BET", txHash }
        }
      };
    const betId = placedBetId(context, receipt);
    if (betId != null) return { ok: true, betId, source: "receipt" };
    return {
      ok: false,
      error: {
        code: "BET_ID_NOT_FOUND",
        message: "BetPlaced not found in receipt logs (still unreconciled).",
        severity: "warning",
        retryable: true
      }
    };
  } catch (error) {
    return { ok: false, error: toDomainError(error) };
  }
}

function sendApproval(
  { write }: SdkContext,
  step: Extract<TxStep, { type: "approve" }>,
  onStage?: Stage
) {
  return write({
    action: "APPROVE",
    address: getAddress(step.token),
    abi: ERC20_ABI,
    functionName: "approve",
    args: [getAddress(step.spender), step.amount],
    beforeWrite: () => onStage?.("approve")
  });
}

/**
 * Simulated again with the plan's gas price and native budget, so a fee, allowance, capacity or
 * reserve that changed since the plan cannot reach the wallet.
 */
function sendBet(
  { contracts, write }: SdkContext,
  { payload, preview }: PlaceBetPlan,
  step: Extract<TxStep, { type: "placeBet" }>,
  onStage?: Stage
) {
  return write({
    action: "PLACE_BET",
    address: contracts.gameHub,
    abi: GAME_HUB_CALL_ABI,
    functionName: "placeBet",
    args: [
      payload.gameId,
      BigInt(payload.poolId),
      payload.params,
      payload.stakeSpec,
      payload.affiliate,
      payload.maxHouseEdgeBps
    ],
    value: step.value,
    gasPrice: preview.gasPrice,
    beforeWrite: () => onStage?.("placeBet")
  });
}

function lacksAllowance(result: TxResult) {
  return result.error?.code === "INSUFFICIENT_ALLOWANCE";
}

/** A bet that failed after its approval was mined, and before it was sent, says so. */
function afterApproval(placeBetTx: TxResult, approveTx: TxResult): TxResult {
  if (placeBetTx.error?.details?.transactionSubmitted !== false) return placeBetTx;
  const error = {
    ...placeBetTx.error,
    details: { ...placeBetTx.error.details, approvalTxHash: approveTx.txHash }
  };
  if (!lacksAllowance(placeBetTx)) return { ...placeBetTx, error };
  return {
    ...placeBetTx,
    error: {
      ...error,
      code: "ALLOWANCE_NOT_CONFIRMED",
      message: "Approval is mined, but the simulation node has not observed the allowance yet.",
      severity: "warning",
      retryable: true
    }
  };
}

function placedBetId(
  { contracts, extractEventArgs }: SdkContext,
  receipt: TransactionReceipt
): bigint | undefined {
  const [placed] = extractEventArgs({
    abi: GameHubAbi,
    receiptLogs: receipt.logs,
    eventName: "BetPlaced",
    address: contracts.gameHub
  });
  return placed?.positionId == null ? undefined : BigInt(placed.positionId as bigint);
}
