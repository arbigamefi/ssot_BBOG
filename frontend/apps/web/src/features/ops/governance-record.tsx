"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { OUTLINE_ON_CARBON } from "../../components/page-styles";
import { formatLocalDateTime } from "../../i18n/format";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { shortHex } from "../assets/format";
import { useGameName } from "../casino/use-game-name";
import { ChangeList, TxLink } from "../governance/change-list";
import { groupOperations, type useOpsGovernance } from "../governance/useGovernance";

/** How many changes are printed before the button that prints the rest. */
const FIRST = 5;

/** Every timelock change, newest first, then the emergency decisions the GameHub recorded. */
export function GovernanceRecord({ read }: { read: ReturnType<typeof useOpsGovernance> }) {
  const t = useTranslations("ops.governance");
  const locale = useLocale();
  const { release } = useRelease();
  const gameName = useGameName();
  const [all, setAll] = React.useState(false);
  const groups = groupOperations(read.data?.operations ?? []).reverse();
  const readable = !read.isError && read.data?.source === "postgres";
  const { voidWindows = [], disabledGames = [] } = (readable && read.data) || {};
  const nameOf = (gameId: string) => {
    const game = release?.gamesMeta.find(
      (item) => item.gameId.toLowerCase() === gameId.toLowerCase()
    );
    return (game && (gameName(game) ?? game.label)) ?? shortHex(gameId);
  };

  return (
    <div className="mt-6 grid gap-y-10">
      <div>
        <ChangeList read={read} groups={all ? groups : groups.slice(0, FIRST)} empty={t("empty")} />
        {readable && !all && groups.length > FIRST ? (
          <button
            type="button"
            onClick={() => setAll(true)}
            className={`mt-6 ${OUTLINE_ON_CARBON}`}
          >
            {t("all", { count: groups.length })}
          </button>
        ) : null}
      </div>
      {readable ? (
        <>
          <Decisions title={t("voidWindows.title")} empty={t("voidWindows.empty")}>
            {voidWindows.map((window) => (
              <Decision key={`${window.txHash}:${window.poolId}`} {...window}>
                {t("voidWindows.row", {
                  pool: window.poolId,
                  cohortEnd: formatLocalDateTime(window.cohortEnd, locale),
                  caller: shortHex(window.caller)
                })}
              </Decision>
            ))}
          </Decisions>
          <Decisions title={t("disabledGames.title")} empty={t("disabledGames.empty")}>
            {disabledGames.map((game) => (
              <Decision key={`${game.txHash}:${game.gameId}`} {...game}>
                {t("disabledGames.row", {
                  game: nameOf(game.gameId),
                  caller: shortHex(game.caller)
                })}
              </Decision>
            ))}
          </Decisions>
        </>
      ) : null}
    </div>
  );
}

function Decisions({
  title,
  empty,
  children
}: {
  title: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <div>
      <h3 className="text-lede font-semibold">{title}</h3>
      {children.length > 0 ? (
        <ul className="mt-3 border-b border-rule-carbon">{children}</ul>
      ) : (
        <p className="mt-2 text-on-carbon-muted">{empty}</p>
      )}
    </div>
  );
}

function Decision({
  blockTimestamp,
  txHash,
  children
}: {
  blockTimestamp?: number;
  txHash: string;
  children: React.ReactNode;
}) {
  const locale = useLocale();
  return (
    <li className="grid grid-cols-1 gap-x-columns gap-y-2 border-t border-rule-carbon py-6 lg:grid-cols-12">
      <div className="lg:col-span-4">
        {blockTimestamp ? (
          <p className="font-semibold">{formatLocalDateTime(blockTimestamp / 1000, locale)}</p>
        ) : null}
        <TxLink hash={txHash} text="tx" />
      </div>
      <p className="break-words lg:col-span-8">{children}</p>
    </li>
  );
}
