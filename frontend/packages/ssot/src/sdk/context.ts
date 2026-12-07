import { getAddress, type Abi, type Address, type Hex, type WalletClient } from "viem";
import type { DomainError } from "../domain";
import type { CreateSSOTSDKParams } from "./create";
import { createTxPipeline } from "./tx-pipeline";
import type { TxResult } from "./types";

/** A result for a transaction that was never sent. */
export function notSent(error: DomainError): TxResult {
  return { txHash: "0x0" as Hex, ok: false, error };
}

export interface ContractCall {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  blockNumber?: bigint;
}

export interface ContractWrite {
  /** Names the transaction in the journal and in error details. */
  action: string;
  address: Address;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
  gasPrice?: bigint;
  gas?: bigint;
  /** Runs right before the wallet is asked. */
  beforeWrite?: () => void;
}

export interface Pool {
  poolId: number;
  asset: Address;
  bank: Address;
  vault: Address;
}

export type SdkContext = ReturnType<typeof createContext>;

/** What every part of the SDK shares: the release's addresses, reads, and simulated writes. */
export function createContext({
  release,
  publicClient,
  walletClient,
  account,
  journal,
  assertWalletContext
}: CreateSSOTSDKParams) {
  const tx = createTxPipeline({ journal, beforeWrite: assertWalletContext });

  function wallet(): { walletClient: WalletClient; account: Address } | { error: DomainError } {
    if (walletClient && account) return { walletClient, account };
    return {
      error: {
        code: "WALLET_NOT_CONNECTED",
        message: "Connect a wallet to perform this action.",
        severity: "warning"
      }
    };
  }

  // Every release pool is served; whether it takes bets is read from PoolRegistry when a bet is planned.
  function pool(poolId: number): Pool | { error: DomainError } {
    const found = release.pools.find((item) => item.poolId === poolId);
    if (found)
      return {
        poolId,
        asset: getAddress(found.asset),
        bank: getAddress(found.bank),
        vault: getAddress(found.vault)
      };
    return {
      error: {
        code: "UNKNOWN_POOL",
        message: `No pool found for poolId ${poolId} in the current release configuration.`,
        severity: "error"
      }
    };
  }

  return {
    release,
    publicClient,
    contracts: {
      gameHub: getAddress(release.contracts.gameHub),
      vrfHub: getAddress(release.contracts.vrfHub),
      poolRegistry: getAddress(release.contracts.poolRegistry),
      settlementRouter: getAddress(release.contracts.settlementRouter),
      referralRegistry: getAddress(release.contracts.refRegistry),
      governanceTimelock: getAddress(release.contracts.governanceTimelock)
    },
    wallet,
    pool,

    requirePool(poolId: number): Pool {
      const found = pool(poolId);
      if ("error" in found) throw new Error(found.error.message);
      return found;
    },

    /** The block every read of one answer is pinned to. */
    async block(opts?: { blockNumber?: bigint }): Promise<bigint> {
      return opts?.blockNumber ?? publicClient.getBlockNumber({ cacheTime: 0 });
    },

    read<T>(call: ContractCall): Promise<T> {
      return publicClient.readContract(call) as Promise<T>;
    },

    /** Simulates, asks the wallet, and waits for the receipt. */
    async write(call: ContractWrite): Promise<TxResult> {
      const signer = wallet();
      if ("error" in signer) return notSent(signer.error);
      return tx.simulateAndWrite({
        chainId: release.chainId,
        releaseDigest: release.releaseDigest,
        publicClient,
        ...signer,
        ...call
      });
    },

    extractEventArgs: tx.extractEventArgs
  };
}
