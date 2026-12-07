"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

import { SlipDialog } from "../../../components/overlay";
import { FOCUS_ON_PAPER, LINK } from "../../../components/styles";
import { getExplorerAddressUrl } from "../../../config/chain-registry";
import type { Room } from "../room/use-game-room";
import { formatFee } from "../room/use-game-terms";
import { formatQuote, quoteRaw } from "./slip-model";

/** What a game's rules say of itself; the rest is the same at every table. */
export type GameRules = {
  /** How a round is played. */
  play: string;
  /** What it pays. */
  pays: string;
};

/** The game's rules on a slip, with today's figures. */
export function RulesSlip({
  game,
  rules,
  room,
  onClose
}: {
  /** The game's name. */
  game: string;
  rules: GameRules;
  room: Room;
  onClose: () => void;
}) {
  const t = useTranslations("casino.table.rules");
  const { chainId, decimals, meta, minStake, symbol } = room;
  const contractHref = getExplorerAddressUrl(chainId, meta.module);
  const wait = room.release.refundTimeoutSeconds;
  const rows = [
    ["play", rules.play],
    ["pays", rules.pays],
    [
      "limits",
      t("limits.body", {
        min: minStake == null ? "—" : formatQuote(quoteRaw(minStake, decimals, "up"), decimals),
        symbol,
        rounds: room.maxRounds
      })
    ],
    ["fees", t("fees.body", { fee: formatFee(room.fee) })],
    [
      "refund",
      t("refund.body", {
        wait: !wait
          ? "—"
          : wait % 3600 === 0
            ? t("hours", { count: wait / 3600 })
            : t("minutes", { count: Math.ceil(wait / 60) })
      })
    ]
  ] as const;

  // On the page itself: inside the main column the site's header would lie over it.
  return createPortal(
    <SlipDialog title={t("title", { game })} closeLabel={t("close")} onClose={onClose}>
      <dl className="mt-5 text-carbon">
        {rows.map(([key, body]) => (
          <div key={key} className="border-t border-thermal py-4 last:pb-2">
            <dt className="font-semibold text-ink">{t(`${key}.title`)}</dt>
            <dd className="mt-1 text-note text-pretty">{body}</dd>
          </div>
        ))}
      </dl>
      {contractHref ? (
        <p className="mt-2 text-note">
          <a
            href={contractHref}
            target="_blank"
            rel="noreferrer noopener"
            className={`${LINK} ${FOCUS_ON_PAPER}`}
          >
            {t("contract")}
          </a>
        </p>
      ) : null}
    </SlipDialog>,
    document.body
  );
}
