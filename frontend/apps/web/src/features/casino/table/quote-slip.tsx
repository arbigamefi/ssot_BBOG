"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { isBettingClosed, type CasinoAccess } from "../../../config/casino-access";
import { requestWalletConnect } from "../../../lib/wallet-connect-events";
import {
  OFFICIAL_CHANNELS,
  SEPOLIA_CASINO_URL,
  TESTNET_ETH_FAUCET,
  TESTNET_USDC_FAUCET
} from "../../../config/site";
import { normalizeBetAmountInput } from "../room/bet-amount";
import type { Room } from "../room/use-game-room";
import { formatFee } from "../room/use-game-terms";
import { SheetHead, type SlipSheet } from "./sheet-head";
import {
  deriveSlipQuote,
  formatQuote,
  formatStake,
  quoteRaw,
  slipMaxStake,
  stakeText,
  type SlipAction,
  type SlipNotice
} from "./slip-model";
import { GameLine, QuoteLine, SlipHeader, type Payout, type SlipGame } from "./slip-parts";
import { DIVIDER, LINE_BUTTON, LINK, MAIN_BUTTON } from "../../../components/styles";
import { SHEET, SHEET_FULL } from "./styles";

const NOTICE = "mb-3 border-l-2 border-ink pl-4 text-note";

/** The bet as it stands: what it pays, what it costs, and the one button that moves it on. */
export function QuoteSlip({
  game,
  room,
  access,
  chainName,
  sheet
}: {
  game: SlipGame;
  room: Room;
  access: CasinoAccess;
  chainName: string;
  sheet: SlipSheet;
}) {
  const t = useTranslations("casino.table");
  const { balance, decimals, maxRounds, perRound, placing, poolMaxStake, rounds, symbol } = room;
  const signing = placing.status === "checking" || placing.status === "signing";
  const total = perRound * BigInt(rounds);
  const minPerRound = room.minStake ?? 0n;
  const hasAccount = Boolean(room.account);

  const quote = deriveSlipQuote({
    access,
    hasAccount,
    wrongNetwork: room.wrongNetwork,
    placing,
    canCheckTransaction: Boolean(room.checkTransaction),
    availability: room.availability,
    perRound,
    rounds,
    minPerRound,
    poolMaxStake,
    balance,
    decimals,
    missing: room.missing
  });
  const minStake = quoteRaw(minPerRound, decimals, "up");
  const maxStake = slipMaxStake({ poolMaxStake, balance, rounds, decimals });
  const locked = signing || isBettingClosed(access);
  const amount = (raw: bigint) => formatQuote(raw, decimals);
  const setStake = (raw: bigint) => room.setStake(stakeText(raw, decimals));

  const [roundsText, setRoundsText] = React.useState(String(rounds));
  React.useEffect(() => setRoundsText(String(rounds)), [rounds]);
  const changeRounds = (next: number) =>
    room.setRounds(Math.min(maxRounds, Math.max(1, Math.floor(next))));

  const top = game.lines?.[0];
  const winLabel = top ? top.label : rounds > 1 ? t("slip.eachWin") : t("slip.ifWin");
  const pays = (payout: Payout) =>
    room.houseEdgeBps == null || perRound === 0n || room.missing
      ? "—"
      : `${amount(payout(perRound, room.houseEdgeBps))} ${symbol}`;
  const stakeLabel = rounds > 1 ? t("slip.stakePer") : t("slip.stake");
  const bad = ["min", "overMax", "balance"].includes(quote.notice?.kind ?? "");

  return (
    <article aria-label={t("slip.label")} className={SHEET}>
      <SheetHead
        sheet={sheet}
        title={rounds > 1 ? t("slip.gameRounds", { game: game.line, rounds }) : game.line}
      >
        <span className="text-note whitespace-nowrap text-faded">
          {winLabel} {pays(game.payout)}
        </span>
      </SheetHead>
      <div className={SHEET_FULL}>
        <div className="max-[720px]:hidden">
          <SlipHeader right={t("slip.title")} />
        </div>
        <GameLine game={game} className="max-[720px]:hidden" />
        <hr className={DIVIDER} />
        <ul>
          {game.lines ? (
            game.lines.map((line) => (
              <QuoteLine key={line.label} label={line.label} value={pays(line.payout)} />
            ))
          ) : (
            <QuoteLine label={winLabel} value={pays(game.payout)} />
          )}
          {rounds > 1 ? (
            <QuoteLine
              label={t("slip.total")}
              value={perRound > 0n ? `${amount(total)} ${symbol}` : "—"}
            />
          ) : null}
          <QuoteLine
            label={t("slip.fee")}
            value={t("slip.feeUpTo", { fee: formatFee(room.fee) })}
            tip={t("slip.feeTip")}
          />
        </ul>
        <hr className={DIVIDER} />
      </div>

      <div className={`flex items-center justify-between gap-4 ${SHEET_FULL}`}>
        <label htmlFor={`${game.id}-rounds`} className="font-semibold">
          {t("slip.rounds")}
        </label>
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            disabled={locked || rounds <= 1}
            aria-label={t("slip.fewer")}
            onClick={() => changeRounds(rounds - 1)}
            className={`${LINE_BUTTON} size-10 px-0 text-lede`}
          >
            −
          </button>
          <input
            id={`${game.id}-rounds`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            disabled={locked}
            value={roundsText}
            onChange={(event) => {
              const text = event.target.value.replace(/\D/g, "");
              setRoundsText(text);
              const next = Number(text);
              if (Number.isInteger(next) && next >= 1 && next <= maxRounds) room.setRounds(next);
            }}
            onBlur={() => setRoundsText(String(rounds))}
            className="h-10 w-12 rounded-print border border-faded bg-transparent text-center font-semibold text-carbon tabular-nums focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink disabled:text-faded"
          />
          <button
            type="button"
            disabled={locked || rounds >= maxRounds}
            aria-label={t("slip.more")}
            onClick={() => changeRounds(rounds + 1)}
            className={`${LINE_BUTTON} size-10 px-0 text-lede`}
          >
            +
          </button>
        </div>
      </div>

      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${SHEET_FULL}`}
      >
        <label htmlFor={`${game.id}-stake`} className="font-semibold">
          {stakeLabel}
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              setStake(clampStake(quoteRaw(perRound / 2n, decimals), minStake, maxStake))
            }
            className={LINE_BUTTON}
          >
            {t("slip.half")}
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              setStake(clampStake(quoteRaw(perRound * 2n, decimals), minStake, maxStake))
            }
            className={LINE_BUTTON}
          >
            {t("slip.double")}
          </button>
          <button
            type="button"
            disabled={locked || maxStake == null}
            onClick={() => maxStake != null && setStake(maxStake)}
            className={LINE_BUTTON}
          >
            {maxStake == null ? t("slip.maxUnknown") : t("slip.max", { amount: amount(maxStake) })}
          </button>
        </div>
      </div>

      <div className="mt-4 max-[720px]:group-data-closed/sheet:mt-2">
        {room.unbooked.map((betId) => (
          <UnbookedNotice key={betId.toString()} betId={betId} />
        ))}
        {quote.notice ? (
          <SlipNoticeText notice={quote.notice} game={game} room={room} chainName={chainName} />
        ) : null}
        <div
          className={`flex flex-wrap gap-1 rounded-sheet border-ink max-md:[&>*:last-child]:flex-[1_0_auto] ${
            bad ? "border-2 p-[3px]" : "border p-1"
          }`}
        >
          <span className="flex min-w-0 flex-[1000_1_112px] items-center md:flex-1">
            <input
              id={`${game.id}-stake`}
              // A closed phone sheet hides the label.
              aria-label={stakeLabel}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={locked}
              value={room.stake}
              aria-invalid={bad || undefined}
              onChange={(event) =>
                room.setStake(normalizeBetAmountInput(event.target.value, decimals))
              }
              className="h-14 min-w-0 flex-1 rounded-print bg-transparent pr-1 pl-3 text-lede font-semibold text-carbon tabular-nums focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink disabled:text-faded md:pl-4"
            />
            <span className="pr-3 text-note text-faded">{symbol}</span>
          </span>
          <MainButton
            action={quote.action}
            room={room}
            chainName={chainName}
            total={total}
            hideSub={bad}
            onSetStake={setStake}
          />
        </div>
      </div>

      {!isBettingClosed(access) && hasAccount && balance != null ? (
        <p className={`mt-4 text-note text-faded ${SHEET_FULL}`}>
          {t("slip.balance", { amount: amount(balance), symbol })}
        </p>
      ) : null}
    </article>
  );
}

function clampStake(value: bigint, min: bigint, max: bigint | undefined) {
  const low = value < min ? min : value;
  return max != null && low > max ? max : low;
}

/** A bet that left the room unsettled (`RoundPhase` "unbooked"). */
function UnbookedNotice({ betId }: { betId: bigint }) {
  const t = useTranslations("casino.table.print");
  return (
    <p role="status" className={NOTICE}>
      <b className="font-semibold">{t("unbooked.title")}</b> {t("unbooked.note")}{" "}
      <Link href={`/portfolio/activity/${betId}`} className={LINK}>
        {t("open")}
      </Link>
    </p>
  );
}

function SlipNoticeText({
  notice,
  game,
  room,
  chainName
}: {
  notice: SlipNotice;
  game: SlipGame;
  room: Room;
  chainName: string;
}) {
  const t = useTranslations("casino.table.notice");
  const { decimals, symbol } = room;
  const amount = (raw: bigint) => formatQuote(raw, decimals);
  const [lead, body] = (() => {
    switch (notice.kind) {
      case "closed":
        return [t("preview.lead"), t(notice.access === "lp" ? "preview.bodyLp" : "preview.body")];
      case "network":
        return [t("network.lead"), t("network.body", { chain: chainName })];
      case "pool":
        return [
          t(`pool.${notice.status}.lead`),
          t(`pool.${notice.status}.body`, { rounds: room.maxRounds })
        ];
      case "min":
        return [
          t("min.lead"),
          t("min.body", { amount: formatStake(notice.min, decimals), symbol })
        ];
      case "overMax":
        return [
          t("overMax.lead"),
          room.rounds > 1
            ? t("overMax.bodyPerRound", {
                chance: game.chance,
                amount: formatStake(notice.max, decimals),
                symbol
              })
            : t("overMax.body", {
                chance: game.chance,
                amount: formatStake(notice.max, decimals),
                symbol
              })
        ];
      case "noCapacity":
        return [t("noCapacity.lead"), t("noCapacity.body")];
      case "balance":
        return [
          t("balance.lead", { symbol }),
          t("balance.body", { amount: amount(notice.balance), symbol, chain: chainName })
        ];
      case "error":
        return [
          t(`error.${notice.error}.lead`, { symbol }),
          t(`error.${notice.error}.body`, { symbol, chain: chainName })
        ];
      case "selection":
        return [game.missing?.lead ?? "", game.missing?.body ?? ""];
    }
  })();
  return (
    <p role="status" className={NOTICE}>
      <b className="font-semibold">{lead}</b> {body}
    </p>
  );
}

/** The main button, as the one action that moves the bet on. */
function MainButton({
  action,
  room,
  chainName,
  total,
  hideSub,
  onSetStake
}: {
  action: SlipAction;
  room: Room;
  chainName: string;
  total: bigint;
  hideSub: boolean;
  onSetStake: (raw: bigint) => void;
}) {
  const t = useTranslations("casino.table.action");
  const closed = useTranslations("casino.closed");
  const { decimals, symbol } = room;
  const className = `${MAIN_BUTTON} md:min-w-44`;
  const content = (label: string, sub?: string) => (
    <>
      <b className="font-semibold">{label}</b>
      {sub && !hideSub ? <small className="text-note font-normal opacity-80">{sub}</small> : null}
    </>
  );
  const button = (label: string, onClick?: () => void, sub?: string) => (
    <button type="button" disabled={!onClick} onClick={onClick} className={className}>
      {content(label, sub)}
    </button>
  );
  const link = (label: string, href: string) => (
    <a href={href} target="_blank" rel="noreferrer noopener" className={className}>
      {content(label)}
    </a>
  );

  switch (action.kind) {
    case "telegram":
      return link(t("telegram"), OFFICIAL_CHANNELS.telegram);
    case "playOnSepolia":
      return link(closed("play"), SEPOLIA_CASINO_URL);
    case "connect":
      return button(t("connect"), requestWalletConnect);
    case "switchNetwork":
      return button(t("switchNetwork", { chain: chainName }), room.switchNetwork);
    case "signing":
      return button(
        t(`signing.${action.step}.label`, { symbol }),
        undefined,
        t(`signing.${action.step}.sub`)
      );
    case "poolLoading":
      return button(t("poolLoading"));
    case "checkAgain":
      return button(t("checkAgain"), room.refresh);
    case "setStake":
      return button(
        action.why === "min"
          ? t("raise", { amount: formatStake(action.to, decimals) })
          : t("lower", { amount: formatStake(action.to, decimals) }),
        () => onSetStake(action.to),
        t(`setStakeSub.${action.why}`)
      );
    case "faucet":
      return action.asset === "usdc"
        ? link(t("faucetUsdc", { symbol }), TESTNET_USDC_FAUCET)
        : link(t("faucetEth"), TESTNET_ETH_FAUCET);
    case "blocked":
      return button(t(`blocked.${action.why}`, { symbol }));
    case "checkTransaction":
      return room.checkingTransaction
        ? button(t("checking"))
        : button(t("checkTransaction"), () => void room.checkTransaction?.());
    case "place":
      return action.approval
        ? button(t("approve", { symbol }), room.placeBet, t("approveSub"))
        : button(
            t("place"),
            room.placeBet,
            t("placeSub", { amount: formatQuote(total, decimals), symbol })
          );
  }
}
