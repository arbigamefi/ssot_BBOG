import { getAddress, zeroAddress, type Address } from "viem";
import { getContractAbis } from "../abis/index.mjs";
import type { DomainError } from "../domain";
import { decodeStakeSpec, type StakeSpec } from "../encoding/stake-spec";
import { planExactApproval, readAllowance } from "./approval";
import { readOpenHolds } from "./bank";
import type { SdkContext } from "./context";
import { toDomainError } from "./errors";
import { getGameConfig, readVRFFee } from "./game-config";
import { MAX_TREE_CAPITAL } from "./vault-deposits";
import type { PlaceBetInput, PlaceBetPlan } from "./types";

const { BankAbi, GameHubAbi, IGameModuleAbi, PoolRegistryAbi } = getContractAbis();

/** Why a bet cannot be planned. */
class Refused extends Error {
  constructor(readonly error: DomainError) {
    super(error.message);
  }
}

function refuse(error: DomainError): never {
  throw new Refused(error);
}

/** Everything one bet needs, read at one block: the fee, the approval, and that the pool can hold it. */
export async function planPlaceBet(
  context: SdkContext,
  input: PlaceBetInput
): Promise<PlaceBetPlan | { error: DomainError }> {
  try {
    const stakeSpec = checkInput(context, input);
    const signer = context.wallet();
    if ("error" in signer) return signer;
    const pool = context.pool(input.poolId);
    if ("error" in pool) return pool;

    const blockNumber = await context.block();
    await checkGame(context, input, blockNumber);
    await checkPool(context, input.poolId, blockNumber);

    const { contracts, release } = context;
    const gasPrice = await context.publicClient.getGasPrice();
    const quotedFee = await readVRFFee(
      context,
      input.gameId,
      input.betCount,
      gasPrice,
      blockNumber
    );
    // Half again, in case L1 gas rises before the bet is mined. GameHub refunds what is not used.
    const vrfFee = quotedFee + quotedFee / 2n;

    const allowance = await readAllowance(
      context,
      { token: pool.asset, owner: signer.account, spender: contracts.gameHub },
      blockNumber
    );
    const approval = planExactApproval({ allowance, required: input.stake });
    const capacity = await checkCapacity(context, {
      input,
      stakeSpec,
      bank: pool.bank,
      player: signer.account,
      blockNumber
    });

    const warnings = [...capacity.warnings];
    if (release.isPlaceholder)
      warnings.push("Release snapshot is marked as placeholder; writes are not recommended.");
    const affiliate = input.affiliate ?? zeroAddress;

    const steps: PlaceBetPlan["steps"] = [
      {
        type: "placeBet",
        to: contracts.gameHub,
        value: vrfFee,
        call: {
          contract: "GameHub",
          fn: "placeBet",
          argsSummary: {
            gameId: input.gameId,
            poolId: input.poolId,
            betCount: input.betCount,
            stake: input.stake,
            affiliate,
            maxHouseEdgeBps: input.maxHouseEdgeBps
          }
        }
      }
    ];
    if (approval.needsApproval)
      steps.unshift({
        type: "approve",
        token: pool.asset,
        spender: contracts.gameHub,
        amount: approval.approveAmount!
      });

    return {
      chainId: input.chainId,
      releaseDigest: release.releaseDigest,
      warnings,
      steps,
      payload: {
        gameId: input.gameId,
        poolId: input.poolId,
        params: input.params,
        stakeSpec,
        affiliate,
        maxHouseEdgeBps: input.maxHouseEdgeBps
      },
      preview: {
        vrfFee,
        gasPrice,
        quoteBlockNumber: blockNumber,
        stake: input.stake,
        allowance,
        ...approval,
        asset: pool.asset,
        bank: pool.bank,
        freeLiquidity: capacity.freeLiquidity,
        requiredReserve: capacity.requiredReserve
      }
    };
  } catch (error) {
    return { error: error instanceof Refused ? error.error : toDomainError(error) };
  }
}

function checkInput({ release }: SdkContext, input: PlaceBetInput): StakeSpec {
  if (input.chainId !== release.chainId)
    refuse({
      code: "CHAIN_MISMATCH",
      message: `Release chainId=${release.chainId} does not match request chainId=${input.chainId}.`,
      severity: "error"
    });
  if (!Number.isInteger(input.betCount) || input.betCount <= 0)
    refuse({
      code: "BAD_INPUT",
      message: "betCount must be a positive integer",
      severity: "error"
    });
  const spec = decodeStakeSpec(input.stakeSpec);
  if (
    spec.betCount !== input.betCount ||
    spec.amountPerRoll * BigInt(spec.betCount) !== input.stake
  )
    refuse({
      code: "STAKE_SPEC_MISMATCH",
      message: "stake and betCount must match encoded stakeSpec.",
      severity: "error"
    });
  if (spec.amountPerRoll <= 0n)
    refuse({ code: "BAD_INPUT", message: "amountPerRoll must be > 0", severity: "error" });
  return spec;
}

async function checkGame(context: SdkContext, input: PlaceBetInput, blockNumber: bigint) {
  const config = await getGameConfig(context, input.gameId, { blockNumber });
  // GameHub refuses both the quote and the bet for a disabled game (ADR-0037 §6).
  if (config.disabled)
    refuse({
      code: "GAME_DISABLED",
      message: "This game is disabled for good and accepts no new bets.",
      severity: "warning",
      details: { gameId: input.gameId }
    });
  if (input.betCount > config.maxBetCount)
    refuse({
      code: "BAD_INPUT",
      message: `This game permits at most ${config.maxBetCount} rounds.`,
      severity: "error"
    });
}

async function checkPool({ contracts, read }: SdkContext, poolId: number, blockNumber: bigint) {
  const [active, paused] = await Promise.all([
    read<boolean>({
      address: contracts.poolRegistry,
      abi: PoolRegistryAbi,
      functionName: "isPoolActive",
      args: [BigInt(poolId)],
      blockNumber
    }),
    read<boolean>({
      address: contracts.gameHub,
      abi: GameHubAbi,
      functionName: "riskInPaused",
      args: [BigInt(poolId)],
      blockNumber
    })
  ]);
  // The release is signed before any pool takes bets; activation is a later timelock operation
  // (ADR-0037 §9 D1). GameHub's riskInPaused also covers inactivity, so activity is checked first.
  if (!active)
    refuse({
      code: "POOL_INACTIVE",
      message: "This pool takes no new bets: it is not active on chain.",
      severity: "warning",
      details: { poolId }
    });
  if (paused)
    refuse({
      code: "RISK_IN_PAUSED",
      message: "New bets are currently paused for this pool.",
      severity: "warning"
    });
}

/** The checks Bank.holdBet makes before it takes a bet. */
async function checkCapacity(
  context: SdkContext,
  {
    input,
    stakeSpec,
    bank,
    player,
    blockNumber
  }: {
    input: PlaceBetInput;
    stakeSpec: StakeSpec;
    bank: Address;
    player: Address;
    blockNumber: bigint;
  }
) {
  const { read, release } = context;
  const module = release.games[input.gameId];
  if (!module)
    refuse({
      code: "UNKNOWN_GAME",
      message: `No game module found for gameId ${input.gameId} in the release bundle.`,
      severity: "error"
    });
  const ofBank = <T>(functionName: string) =>
    read<T>({ address: bank, abi: BankAbi, functionName, blockNumber });
  const [requiredReserve, accounting, openHolds, maxOpenHolds, minBetAmount, holds] =
    await Promise.all([
      read<bigint>({
        address: getAddress(module),
        abi: IGameModuleAbi,
        functionName: "maxPayout",
        args: [input.params, stakeSpec],
        blockNumber
      }),
      ofBank<{
        G: bigint;
        R: bigint;
        L: bigint;
        riskReserveBps: bigint | number;
        accountingValid: boolean;
      }>("getSSOT"),
      ofBank<bigint>("openHolds"),
      ofBank<bigint>("MAX_OPEN_HOLDS"),
      ofBank<bigint>("minBetAmount"),
      readOpenHolds(context, bank, player, blockNumber)
    ]);

  if (!accounting.accountingValid || BigInt(accounting.L) <= 0n)
    refuse({
      code: "INSUFFICIENT_LIQUIDITY",
      message: "Pool capital is unavailable for new bets.",
      severity: "warning"
    });
  if (stakeSpec.amountPerRoll < minBetAmount)
    refuse({
      code: "STAKE_BELOW_MINIMUM",
      message: `Each round must stake at least ${minBetAmount} asset units.`,
      severity: "warning"
    });
  if (openHolds >= maxOpenHolds)
    refuse({
      code: "POOL_CAPACITY_FULL",
      message: "This pool is temporarily at capacity. Wait for a pending bet to finish.",
      severity: "warning",
      retryable: true
    });
  // Bank.holdBet checks the per-player cap after the Bank-wide one (ADR-0037 §5).
  if (holds.open >= holds.max)
    refuse({
      code: "PLAYER_OPEN_HOLD_LIMIT",
      message: `This wallet already has ${holds.open} of ${holds.max} open bets in this pool. Try again after one settles.`,
      severity: "warning",
      retryable: true,
      details: { player, open: holds.open.toString(), max: holds.max.toString() }
    });

  const reserved = BigInt(accounting.R);
  const riskReserveBps = BigInt(accounting.riskReserveBps);
  /** What the pool could still reserve, were its risk assets this much. */
  const freeOf = (riskAssets: bigint) => {
    const free = riskAssets - reserved - (riskAssets * riskReserveBps) / 10_000n;
    return free > 0n ? free : 0n;
  };
  const riskAssets = BigInt(accounting.G);
  const available = freeOf(riskAssets + input.stake);
  if (
    riskAssets + input.stake > MAX_TREE_CAPITAL ||
    requiredReserve < input.stake ||
    requiredReserve > available
  )
    refuse({
      code: "INSUFFICIENT_LIQUIDITY",
      message: `Bank liquidity insufficient. Required reserve: ${requiredReserve}, available after stake: ${available}. Reduce your stake or wait for more deposits.`,
      severity: "warning",
      details: { required: requiredReserve.toString(), available: available.toString() }
    });

  // Over nine tenths of what is available: the next bet could take it first.
  const tight = available > 0n && requiredReserve * 10n > available * 9n;
  return {
    requiredReserve,
    freeLiquidity: freeOf(riskAssets),
    warnings: tight
      ? ["Bank liquidity is tight — your bet may revert if another bet is placed first."]
      : []
  };
}
