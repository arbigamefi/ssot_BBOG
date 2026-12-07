"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { useRelease } from "../../ssot/release/release-provider";
import { useRecentBets } from "../betting/use-recent-bets";
import { gameKey, isGameSlug } from "../casino/games";
import { receiptFromRow } from "../receipt/receipt";
import type { PrintableReceipt } from "./receipt-printer";

/** How many settled bets the printer rotates through. */
const COUNT = 5;

/** The latest settled bets, as the printer prints them. */
export function useLatestReceipts() {
  const t = useTranslations("home.games.items");
  const { chainId, release } = useRelease();
  // Unsettled bets are skipped, so read more rows than the printer shows.
  const bets = useRecentBets({ limit: 20 });
  const receipts = React.useMemo(() => {
    const printable: PrintableReceipt[] = [];
    if (!release) return printable;
    const slugs = new Map(release.gamesMeta.map((game) => [game.gameId, game.slug]));
    const assets = new Map(release.assets.map((asset) => [asset.address, asset]));
    for (const row of bets.data ?? []) {
      const asset = (row.asset && assets.get(row.asset.toLowerCase())) || release.assets[0];
      const slug = row.gameId && slugs.get(row.gameId.toLowerCase());
      // Refunds and voids have their own receipts.
      if (row.state !== "finalized" || !asset || !slug || !isGameSlug(slug)) continue;
      const receipt = receiptFromRow(row, { chainId, decimals: asset.decimals });
      if (!receipt) continue;
      printable.push({ ...receipt, game: t(`${gameKey(slug)}.name`), symbol: asset.symbol });
      if (printable.length === COUNT) break;
    }
    return printable;
  }, [bets.data, chainId, release, t]);
  return {
    receipts,
    status: bets.isPending
      ? ("loading" as const)
      : bets.isError
        ? ("error" as const)
        : ("ready" as const)
  };
}
