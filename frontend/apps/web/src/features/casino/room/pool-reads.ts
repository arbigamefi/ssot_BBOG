import * as React from "react";
import type { Address } from "@ssot/ssot/sdk";

// What a room reads from the pool's Bank, again every few seconds.

const BALANCE_MS = 10_000;
const POOL_MS = 20_000;

type BalanceSdk = {
  account?: Address;
  bank?: { getAssetBalance: (asset: Address, account: Address) => Promise<bigint> };
};

/** The wallet's balance of the pool's asset; null until it is read. */
export function useWalletBalance({
  sdk,
  asset,
  refreshKey
}: {
  sdk: BalanceSdk | undefined;
  asset: Address;
  refreshKey: unknown;
}): bigint | null {
  const [balance, setBalance] = React.useState<bigint | null>(null);
  const account = sdk?.account;
  const bank = sdk?.bank;

  React.useEffect(() => {
    if (!account || !bank) {
      setBalance(null);
      return;
    }
    let cancelled = false;
    const read = () =>
      bank.getAssetBalance(asset, account).then(
        (raw) => !cancelled && setBalance(raw),
        () => !cancelled && setBalance(null)
      );
    void read();
    const interval = setInterval(read, BALANCE_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [account, asset, bank, refreshKey]);

  return balance;
}

export type PoolSnapshot = {
  L: bigint;
  G: bigint;
  R: bigint;
  minBetAmount: bigint;
  openHolds: bigint;
  maxOpenHolds: bigint;
  accountingValid: boolean;
  riskInPaused: boolean;
  /** PoolRegistry activity: an inactive pool takes no new bets (not started, or stopped). */
  poolActive: boolean;
  riskReserveBps: number;
};

type SnapshotSdk = {
  bank?: { getSnapshot: (poolId: number) => Promise<PoolSnapshot> };
};

type OpenHoldsSdk = {
  bank?: {
    getOpenHolds: (poolId: number, player: Address) => Promise<{ open: bigint; max: bigint }>;
  };
};

/** Whether a bet can be placed, or why not. */
export type Availability =
  | "loading"
  | "unavailable"
  | "paused"
  | "inactive"
  | "ready"
  | "full"
  | "playerLimit"
  | "noLiquidity"
  | "invalidAccounting"
  | "gameUnavailable"
  | "invalidCount";

/** The pool's snapshot, readable without a wallet. */
export function usePoolSnapshot({ sdk, poolId }: { sdk: SnapshotSdk | undefined; poolId: number }) {
  const bank = sdk?.bank;
  const [revision, refresh] = React.useReducer((value: number) => value + 1, 0);
  const [readState, setReadState] = React.useState<{
    bank: SnapshotSdk["bank"];
    poolId: number;
    revision: number;
    snapshot: PoolSnapshot | null;
    status: Availability;
  }>();

  React.useEffect(() => {
    if (!bank) return;
    let cancelled = false;
    let reading = false;
    const read = async () => {
      if (reading) return;
      reading = true;
      try {
        const snapshot = await bank.getSnapshot(poolId);
        if (!cancelled)
          setReadState({
            bank,
            poolId,
            revision,
            snapshot,
            status: !snapshot.accountingValid
              ? "invalidAccounting"
              : snapshot.riskInPaused
                ? "paused"
                : !snapshot.poolActive
                  ? "inactive"
                  : snapshot.openHolds >= snapshot.maxOpenHolds
                    ? "full"
                    : snapshot.L <= 0n
                      ? "noLiquidity"
                      : "ready"
          });
      } catch {
        if (!cancelled)
          setReadState({ bank, poolId, revision, snapshot: null, status: "unavailable" });
      } finally {
        reading = false;
      }
    };
    void read();
    const interval = setInterval(read, POOL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [bank, poolId, revision]);

  // Never reuse the previous chain/pool's ready state during a React render.
  const current =
    readState?.bank === bank && readState?.poolId === poolId && readState?.revision === revision
      ? readState
      : undefined;
  return {
    snapshot: current?.snapshot ?? null,
    status: current?.status ?? ("loading" as Availability),
    refresh
  };
}

/**
 * The connected player's open bets in one pool's Bank and the per-player cap (ADR-0037 §5: two).
 * A failed read reports no limit: planPlaceBet checks the cap again before any wallet prompt.
 */
export function usePlayerOpenHolds({
  sdk,
  poolId,
  account
}: {
  sdk: OpenHoldsSdk | undefined;
  poolId: number;
  account: Address | undefined;
}) {
  const bank = sdk?.bank;
  const [revision, refresh] = React.useReducer((value: number) => value + 1, 0);
  const [readState, setReadState] = React.useState<{
    bank: OpenHoldsSdk["bank"];
    poolId: number;
    account?: string;
    holds: { open: bigint; max: bigint } | null;
  }>();

  React.useEffect(() => {
    if (!bank || !account) return;
    let cancelled = false;
    let reading = false;
    const read = async () => {
      if (reading) return;
      reading = true;
      try {
        const holds = await bank.getOpenHolds(poolId, account);
        if (!cancelled) setReadState({ bank, poolId, account, holds });
      } catch {
        if (!cancelled) setReadState({ bank, poolId, account, holds: null });
      } finally {
        reading = false;
      }
    };
    void read();
    const interval = setInterval(read, POOL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [account, bank, poolId, revision]);

  // Never show another wallet's or pool's count.
  const holds =
    readState &&
    readState.bank === bank &&
    readState.poolId === poolId &&
    readState.account === account
      ? readState.holds
      : null;
  return { atLimit: holds != null && holds.open >= holds.max, refresh };
}
