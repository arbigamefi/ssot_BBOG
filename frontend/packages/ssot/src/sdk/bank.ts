import { getAddress, type Address } from "viem";
import { ERC20_ABI } from "../abis/erc20";
import { getContractAbis } from "../abis/index.mjs";
import { notSent, type SdkContext } from "./context";
import { decodeLPStatus, verifyVaultBinding } from "./vault-deposits";
import type { SSOTBankAPI, TxResult } from "./types";

const { BankAbi, PoolRegistryAbi, SettlementRouterAbi } = getContractAbis();

/** Bank.getSSOT, as viem decodes it. */
interface ChainAccounting {
  L: bigint;
  P: bigint;
  R: bigint;
  K: bigint;
  G: bigint;
  PP: bigint;
  PF: bigint;
  XP: bigint;
  bankCash: bigint;
  vaultCash: bigint;
  bankSurplus: bigint;
  vaultSurplus: bigint;
  lpFreeCapital: bigint;
  riskReserve: bigint;
  riskFree: bigint;
  riskReserveBps: bigint | number;
  withdrawalBuffer: bigint;
  withdrawalBufferBps: bigint | number;
  accountingValid: boolean;
  riskInPaused: boolean;
}

/** Bank.getPerformance's tuple, in order. */
const PERFORMANCE = [
  "totalTurnover",
  "totalPayoutGross",
  "totalPayoutNet",
  "totalRefunded",
  "totalFeeOnPayout",
  "totalProtocolFeeAccrued",
  "totalBetsHeld",
  "totalBetsSettled",
  "totalBetsRefunded",
  "totalBetsVoided",
  "totalVoided"
] as const;

/** The player's open holds in this Bank, and how many it allows. */
export async function readOpenHolds(
  { read }: SdkContext,
  bank: Address,
  player: Address,
  blockNumber?: bigint
) {
  const [open, max] = await Promise.all([
    read<bigint>({
      address: bank,
      abi: BankAbi,
      functionName: "openHoldsOf",
      args: [player],
      blockNumber
    }),
    read<bigint>({
      address: bank,
      abi: BankAbi,
      functionName: "MAX_OPEN_HOLDS_PER_PLAYER",
      blockNumber
    })
  ]);
  return { open: BigInt(open), max: BigInt(max) };
}

export function createBankApi(context: SdkContext): SSOTBankAPI {
  const { contracts, publicClient, read, release, requirePool } = context;

  function readBank<T>(
    poolId: number,
    functionName: string,
    args?: readonly unknown[],
    blockNumber?: bigint
  ) {
    return read<T>({
      address: requirePool(poolId).bank,
      abi: BankAbi,
      functionName,
      args,
      blockNumber
    });
  }

  async function writeBank(
    poolId: number,
    action: string,
    functionName: string,
    args: (self: Address) => readonly unknown[]
  ): Promise<TxResult> {
    const signer = context.wallet();
    if ("error" in signer) return notSent(signer.error);
    const pool = context.pool(poolId);
    if ("error" in pool) return notSent(pool.error);
    return context.write({
      action,
      address: pool.bank,
      abi: BankAbi,
      functionName,
      args: args(signer.account)
    });
  }

  return {
    async getSnapshot(poolId, opts) {
      const pool = requirePool(poolId);
      const blockNumber = await context.block(opts);
      const block = await publicClient.getBlock({ blockNumber });
      await verifyVaultBinding(publicClient, pool, blockNumber);
      const ofBank = <T>(functionName: string) =>
        readBank<T>(poolId, functionName, undefined, blockNumber);
      const [ssot, performance, lp, openHolds, maxOpenHolds, minBetAmount, unbooked, poolActive] =
        await Promise.all([
          ofBank<ChainAccounting>("getSSOT"),
          ofBank<readonly bigint[]>("getPerformance"),
          ofBank<readonly [bigint, bigint, number]>("lpAccounting"),
          ofBank<bigint>("openHolds"),
          ofBank<bigint>("MAX_OPEN_HOLDS"),
          ofBank<bigint>("minBetAmount"),
          read<bigint>({
            address: contracts.settlementRouter,
            abi: SettlementRouterAbi,
            functionName: "unbookedResultCount",
            args: [pool.bank],
            blockNumber
          }),
          read<boolean>({
            address: contracts.poolRegistry,
            abi: PoolRegistryAbi,
            functionName: "isPoolActive",
            args: [BigInt(poolId)],
            blockNumber
          })
        ]);
      const totals = Object.fromEntries(
        PERFORMANCE.map((name, index) => [name, BigInt(performance[index]!)])
      ) as Record<(typeof PERFORMANCE)[number], bigint>;
      return {
        ...pool,
        chainId: release.chainId,
        L: BigInt(ssot.L),
        P: BigInt(ssot.P),
        R: BigInt(ssot.R),
        K: BigInt(ssot.K),
        G: BigInt(ssot.G),
        bankCash: BigInt(ssot.bankCash),
        vaultCash: BigInt(ssot.vaultCash),
        bankSurplus: BigInt(ssot.bankSurplus),
        vaultSurplus: BigInt(ssot.vaultSurplus),
        accountingValid: ssot.accountingValid,
        lpStatus: ssot.accountingValid ? decodeLPStatus(lp[2]) : "invalidAccounting",
        unbookedResultCount: BigInt(unbooked),
        poolActive: Boolean(poolActive),
        openHolds,
        maxOpenHolds,
        minBetAmount,
        lpFreeCapital: BigInt(ssot.lpFreeCapital),
        playerPayableTotal: BigInt(ssot.PP),
        updatedAtBlock: blockNumber,
        snapshotTimestamp: block.timestamp,
        riskInPaused: ssot.riskInPaused,
        riskReserveBps: Number(ssot.riskReserveBps),
        riskReserve: BigInt(ssot.riskReserve),
        riskFree: BigInt(ssot.riskFree),
        withdrawalBufferBps: Number(ssot.withdrawalBufferBps),
        withdrawalBuffer: BigInt(ssot.withdrawalBuffer),
        protocolFeesPayable: BigInt(ssot.PF),
        externalPayablesTotal: BigInt(ssot.XP),
        ...totals
      };
    },

    getAssetBalance: (asset, user) =>
      read<bigint>({
        address: asset,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [user]
      }),

    async getOpenHolds(poolId, player, opts) {
      const { bank } = requirePool(poolId);
      return readOpenHolds(context, bank, getAddress(player), await context.block(opts));
    },

    // Async, so that an unknown pool rejects rather than throws.
    getPlayerPayable: async (poolId, player, opts) =>
      readBank<bigint>(poolId, "playerPayable", [player], opts?.blockNumber),

    claimPlayerPayable: (poolId, player) =>
      writeBank(poolId, "CLAIM_PLAYER_PAYABLE", "claimPlayerPayable", (self) => [player ?? self]),

    async getXPBuckets(poolId, payee) {
      const of = (functionName: string) => readBank<bigint>(poolId, functionName, [payee]);
      const [accrued, locked, holdback, holdbackReleasable] = await Promise.all([
        of("xpAccruedOf"),
        of("xpLockedOf"),
        of("xpHoldbackOf"),
        of("holdbackReleasable")
      ]);
      return { payee, accrued, locked, holdback, holdbackReleasable };
    },

    async getRewardRules(poolId) {
      const [unlockTurnover, vestingSeconds] = await Promise.all([
        readBank<bigint>(poolId, "minPlayerTurnoverForUnlock"),
        readBank<bigint>(poolId, "holdbackVestingSeconds")
      ]);
      return { unlockTurnover, vestingSeconds };
    },

    getLockedRewards: async (poolId, payee, sourcePlayers) =>
      Promise.all(
        sourcePlayers.map(async (player) => {
          const [locked, turnover] = await Promise.all([
            readBank<bigint>(poolId, "xpLockedBySource", [payee, player]),
            readBank<bigint>(poolId, "playerTurnover", [player])
          ]);
          return { player, locked, turnover };
        })
      ),

    claimXPAccrued: (poolId, amount, receiver) =>
      writeBank(poolId, "CLAIM_XP_ACCRUED", "claimXPAccrued", () => [amount, receiver]),

    unlockXPLocked: (poolId, payee, sourcePlayer) =>
      writeBank(poolId, "UNLOCK_XP_LOCKED", "unlockXPLocked", () => [payee, sourcePlayer]),

    syncXPHoldback: (poolId, payee) =>
      writeBank(poolId, "SYNC_XP_HOLDBACK", "syncXPHoldback", () => [payee])
  };
}
