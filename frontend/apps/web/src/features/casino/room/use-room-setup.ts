"use client";

import * as React from "react";
import type { Hex } from "@ssot/ssot/sdk";

import { useRelease } from "../../../ssot/release/release-provider";
import {
  getDefaultCasinoPoolAssetContext,
  type PoolAssetContext
} from "../../../ssot/release/pool-asset";
import type { GameSlug } from "../games";

type Release = NonNullable<ReturnType<typeof useRelease>["release"]>;

/** Where a room's bets go: the release, the game's contract and the pool that pays. */
export type RoomSetup = {
  chainId: number;
  release: Release;
  meta: {
    slug: string;
    label: string;
    gameId: Hex;
    module: Hex;
    /** The most rounds the release gives the game; the chain's own limit wins once it is read. */
    maxBetCount: number;
  };
  pool: PoolAssetContext;
};

/** Null when this network's release does not have the game. */
export function useRoomSetup(slug: GameSlug): RoomSetup | null {
  const { release, chainId } = useRelease();
  return React.useMemo(() => {
    const meta = release?.gamesMeta.find((game) => game.slug === slug);
    const pool = release && getDefaultCasinoPoolAssetContext(release);
    if (!release || !meta || !pool) return null;
    return { chainId, release, meta: meta as RoomSetup["meta"], pool };
  }, [chainId, release, slug]);
}
