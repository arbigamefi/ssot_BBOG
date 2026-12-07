"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import type { DomainBet } from "@ssot/ssot";

import { requestWalletConnect } from "../../lib/wallet-connect-events";
import { formatLocalDateTime } from "../../i18n/format";
import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { DIVIDER, LINE_BUTTON, MAIN_BUTTON } from "../../components/styles";
import { ReceiptClaim } from "../receipt/receipt-claim";
import { useChainName } from "./portfolio-head";
import { useOpenBet } from "./use-open-bet";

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
  const { checked, stuck, refundable, refund, settle, voidBet, sending } = useOpenBet(bet, onSent);

  return (
    <>
      {bet.state === "placed" && checked && !stuck ? (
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
              onClick={refund}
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
            onClick={settle}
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
                onClick={voidBet}
              />
              <p className="mt-2 text-note text-faded">{t("void.keeper")}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
