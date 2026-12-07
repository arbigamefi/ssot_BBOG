"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import type { DomainBet } from "@ssot/ssot";

import { requestWalletConnect } from "../../app-shell/wallet-connect-events";
import { formatLocalDateTime } from "../../i18n/format";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../ssot/sdk";
import { DIVIDER, LINE_BUTTON, MAIN_BUTTON } from "../casino/table-room/styles";
import { ReceiptClaim } from "../receipt/receipt-claim";
import { useSendTx } from "../tx/useSendTx";
import { useChainName } from "./portfolio-head";

/** A button that sends one transaction, or first asks for the wallet or the network it needs. */
function TxButton({
  label,
  busyLabel,
  busy,
  onClick,
  quiet
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  onClick: () => void;
  quiet?: boolean;
}) {
  const t = useTranslations("casino.table.action");
  const { readOnly } = useRelease();
  const { sdk, wrongNetwork, switchNetwork } = useSSOTSDK();
  const chain = useChainName();
  const className = `${quiet ? LINE_BUTTON : MAIN_BUTTON} mt-3 w-full`;
  if (!sdk?.account)
    return (
      <button type="button" onClick={requestWalletConnect} className={className}>
        {t("connect")}
      </button>
    );
  if (wrongNetwork && !readOnly)
    return (
      <button type="button" onClick={switchNetwork} className={className}>
        {t("switchNetwork", { chain })}
      </button>
    );
  return (
    <button type="button" disabled={busy || readOnly} onClick={onClick} className={className}>
      {busy ? busyLabel : label}
    </button>
  );
}

/**
 * What the player can do about the bet now. Bets settle on their own; every button here is the
 * fallback the contract keeps open: the refund when no random number came in time, the settlement,
 * the void of a result that cannot be settled, and the claim of what a void returned.
 */
export function BetActions({
  bet,
  symbol,
  decimals,
  onSent
}: {
  bet: DomainBet;
  symbol: string;
  decimals: number;
  onSent: () => void;
}) {
  const { release, chainId } = useRelease();
  if (bet.state === "voided") {
    const poolId = release?.pools?.find(
      (pool) => pool.bank.toLowerCase() === bet.bank.toLowerCase()
    )?.poolId;
    return poolId == null ? null : (
      <ReceiptClaim
        chainId={chainId}
        poolId={poolId}
        player={bet.player}
        symbol={symbol}
        decimals={decimals}
      />
    );
  }
  if (bet.state !== "placed" && bet.state !== "randomReady") return null;
  return <OpenBetActions bet={bet} onSent={onSent} />;
}

function OpenBetActions({ bet, onSent }: { bet: DomainBet; onSent: () => void }) {
  const t = useTranslations("portfolio.bet");
  const receipt = useTranslations("receipt.printing");
  const locale = useLocale();
  const { sdk } = useSSOTSDK();
  const { send, sending } = useSendTx();
  // A result that arrived but is not booked can no longer be refunded; it settles or is voided.
  const status = useQuery({
    queryKey: ["ssot", "voidStatus", sdk?.release.chainId, bet.betId.toString()],
    enabled: Boolean(sdk),
    queryFn: () => sdk!.gameHub.getVoidStatus(bet.betId),
    refetchInterval: 30_000
  });
  const stuck = status.data?.resultReceived ? status.data : undefined;
  const refundable = !bet.refundDeadline || Date.now() >= bet.refundDeadline * 1000;
  const sent = () => {
    onSent();
    void status.refetch();
  };

  const refund = async () => {
    if (!sdk) return;
    await send(
      () => sdk.gameHub.refund(bet.betId),
      () => t("toast.refunded")
    );
    sent();
  };
  const settle = async () => {
    if (!sdk) return;
    await send(
      () => sdk.gameHub.finalize(bet.betId),
      () => t("toast.settled")
    );
    sent();
  };
  const voidBet = async () => {
    if (!sdk) return;
    await send(
      () => sdk.gameHub.voidBet(bet.betId),
      (result) =>
        t(
          result.outcome === "settled"
            ? "void.toast.settled"
            : result.outcome === "voided"
              ? "void.toast.voided"
              : "void.toast.sent"
        )
    );
    sent();
  };

  return (
    <>
      {bet.state === "placed" && !status.isPending && !stuck ? (
        <div className="mt-4">
          <p className="text-note">
            {refundable
              ? t("refund.ready")
              : receipt("refund", { time: formatLocalDateTime(bet.refundDeadline, locale) })}
          </p>
          {refundable ? (
            <TxButton
              label={t("refund.action")}
              busyLabel={t("refund.busy")}
              busy={sending}
              onClick={() => void refund()}
            />
          ) : null}
        </div>
      ) : null}
      {bet.state === "randomReady" ? (
        <div className="mt-4">
          <p className="text-note">{t("settle.note")}</p>
          <TxButton
            label={t("settle.action")}
            busyLabel={t("settle.busy")}
            busy={sending}
            quiet={stuck?.voidable}
            onClick={() => void settle()}
          />
        </div>
      ) : null}
      {stuck ? (
        <div data-testid="bet-void-status">
          <hr className={DIVIDER} />
          <p className="font-semibold">{t("void.title")}</p>
          <p className="mt-1 text-note">
            {stuck.voidable
              ? t("void.eligible")
              : t("void.notYet", { time: formatLocalDateTime(stuck.eligibleAt, locale) })}
          </p>
          {stuck.voidable ? (
            <>
              <TxButton
                label={t("void.action")}
                busyLabel={t("void.busy")}
                busy={sending}
                onClick={() => void voidBet()}
              />
              <p className="mt-2 text-note text-faded">{t("void.keeper")}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
