"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { requestWalletConnect } from "../../app-shell/wallet-connect-events";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../ssot/sdk";
import { DIVIDER, LINE_BUTTON, MAIN_BUTTON } from "../casino/table-room/styles";
import { useChainName } from "../portfolio/portfolio-head";
import { shortId } from "../receipt/receipt";
import { buildShareIntentUrl, buildShareUrl } from "../share/share-link";
import { useReferrer } from "./useRewards";

const SHARE = ["telegram", "x"] as const;

/** The wallet's referral link on paper, to copy or share, and who referred the wallet itself. */
export function LinkSlip() {
  const t = useTranslations("rewards.slip");
  const action = useTranslations("casino.table.action");
  const { sdk } = useSSOTSDK();
  const account = sdk?.account;
  return (
    <article
      aria-label={t("label")}
      data-testid="link-slip"
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("label")}</span>
      </header>
      {account ? (
        <>
          <ReferralLink account={account} />
          <hr className={DIVIDER} />
          <Referrer />
        </>
      ) : (
        <>
          <p className="mt-4 text-lede">{t("connect")}</p>
          <button
            type="button"
            onClick={requestWalletConnect}
            className={`mt-5 w-full ${MAIN_BUTTON}`}
          >
            {action("connect")}
          </button>
        </>
      )}
    </article>
  );
}

function ReferralLink({ account }: { account: string }) {
  const t = useTranslations("rewards.slip");
  const [origin, setOrigin] = React.useState<string>();
  const [status, setStatus] = React.useState<"copied" | "copyFailed">();
  React.useEffect(() => setOrigin(window.location.origin), []);
  const url = origin ? buildShareUrl({ href: `${origin}/casino`, referrer: account }) : undefined;
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("copyFailed");
    }
  };
  return (
    <>
      <p className="mt-4 min-h-[2lh] text-lede font-semibold break-all select-all">
        {url?.replace(/^https?:\/\//, "")}
      </p>
      <p className="mt-2 text-note text-faded">{t("address")}</p>
      <button
        type="button"
        onClick={() => void copy()}
        disabled={!url}
        className={`mt-5 w-full ${MAIN_BUTTON}`}
      >
        {t("copy")}
      </button>
      <p role="status" className={status ? "mt-2 text-note" : "sr-only"}>
        {status ? t(status) : ""}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {SHARE.map((platform) => (
          <a
            key={platform}
            href={url ? buildShareIntentUrl({ platform, text: t("shareText"), url }) : undefined}
            target="_blank"
            rel="noreferrer noopener"
            className={LINE_BUTTON}
          >
            {t(platform)}
          </a>
        ))}
      </div>
    </>
  );
}

function Referrer() {
  const t = useTranslations("rewards.slip");
  const action = useTranslations("casino.table.action");
  const { readOnly } = useRelease();
  const { wrongNetwork, switchNetwork } = useSSOTSDK();
  const chain = useChainName();
  const { referrer, none, failed, invited, sending, bind } = useReferrer();
  return (
    <>
      <p className="flex items-baseline gap-2">
        <span>{t("referrer")}</span>
        <span aria-hidden="true" className="print-leader" />
        <span className="text-right font-semibold whitespace-nowrap tabular-nums">
          {referrer ? shortId(referrer) : t(failed ? "unavailable" : none ? "none" : "checking")}
        </span>
      </p>
      {invited ? (
        <div className="mt-3">
          <p className="border-l-2 border-ink pl-4 text-note">
            {t("invited", { wallet: shortId(invited) })}
          </p>
          {readOnly ? null : wrongNetwork ? (
            <button type="button" onClick={switchNetwork} className={`mt-3 w-full ${LINE_BUTTON}`}>
              {action("switchNetwork", { chain })}
            </button>
          ) : (
            <button
              type="button"
              disabled={sending}
              onClick={() => void bind()}
              className={`mt-3 w-full ${LINE_BUTTON}`}
            >
              {t(sending ? "binding" : "bind")}
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}
