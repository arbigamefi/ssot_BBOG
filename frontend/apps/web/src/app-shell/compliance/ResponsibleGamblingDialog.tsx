"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { SlipDialog } from "../../components/overlay";
import {
  DIVIDER,
  FOCUS_ON_PAPER,
  LINE_BUTTON,
  MAIN_BUTTON
} from "../../features/casino/table-room/styles";
import { useCompliance } from "./ComplianceProvider";
import { formatUntil } from "./format-until";

const PERIODS = [
  { key: "d1", days: 1 },
  { key: "d7", days: 7 },
  { key: "d30", days: 30 },
  { key: "d180", days: 180 }
] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Player-facing responsible-gambling controls: an in-session reality-check
 * cadence and self-exclusion, both kept in this browser. Daily deposit and loss
 * limits are left out until something enforces them: a limit the site shows but
 * does not apply would let a player believe they are protected.
 */
export function ResponsibleGamblingDialog() {
  const { rgDialogOpen } = useCompliance();
  return rgDialogOpen ? <ResponsibleGamblingSlip /> : null;
}

function ResponsibleGamblingSlip() {
  const t = useTranslations("compliance.responsible");
  const { closeRgDialog, limits, setLimits } = useCompliance();
  const [reminder, setReminder] = React.useState(
    limits.sessionReminderMinutes ? String(limits.sessionReminderMinutes) : ""
  );

  return (
    <SlipDialog
      title={t("title")}
      lede={t("intro")}
      onClose={closeRgDialog}
      closeLabel={t("close")}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Whole minutes, not an asset amount. Blank or zero turns the reminder off.
          setLimits({ sessionReminderMinutes: Number(reminder) || undefined });
          closeRgDialog();
        }}
        className="mt-5"
      >
        <label htmlFor="rg-reminder" className="font-semibold">
          {t("sessionReminder")}
        </label>
        <div className="mt-2 flex flex-wrap gap-1 rounded-sheet border border-ink p-1">
          <span className="flex min-w-0 flex-1 items-center">
            <input
              id="rg-reminder"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={reminder}
              onChange={(event) => setReminder(event.currentTarget.value.replace(/\D/g, ""))}
              placeholder={t("off")}
              className="h-14 w-24 min-w-0 flex-1 rounded-print bg-transparent pr-1 pl-3 text-lede font-semibold text-carbon tabular-nums placeholder:font-normal placeholder:text-faded focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink"
            />
            <span className="pr-3 text-note text-faded">{t("minutes")}</span>
          </span>
          <button type="submit" className={`${MAIN_BUTTON} max-[420px]:w-full`}>
            {t("saveReminder")}
          </button>
        </div>
      </form>
      <hr className={DIVIDER} />
      <SelfExclude />
    </SlipDialog>
  );
}

function SelfExclude() {
  const t = useTranslations("compliance.responsible.selfExclude");
  const locale = useLocale();
  const { isSelfExcluded, selfExcludedUntil, selfExclude } = useCompliance();
  const [chosen, setChosen] = React.useState<(typeof PERIODS)[number] | null>(null);
  const until = isSelfExcluded ? selfExcludedUntil : undefined;
  // A running exclusion can only get longer.
  const periods = PERIODS.filter(({ days }) => !until || Date.now() + days * DAY_MS > until);

  return (
    <section aria-labelledby="rg-exclude">
      <h3 id="rg-exclude" className="font-semibold">
        {t("title")}
      </h3>
      {chosen ? (
        <div role="alert">
          <p className="mt-1 text-carbon">{t("confirm", { period: t(chosen.key) })}</p>
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={() => selfExclude(chosen.days * DAY_MS)}
              className={MAIN_BUTTON}
            >
              {t("confirmAction", { period: t(chosen.key) })}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => setChosen(null)}
              className={`${LINE_BUTTON} min-h-12 ${FOCUS_ON_PAPER}`}
            >
              {t("back")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-carbon">
            {until ? t("active", { until: formatUntil(until, locale) }) : t("description")}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 min-[420px]:grid-cols-4">
            {periods.map((period) => (
              <button
                key={period.key}
                type="button"
                onClick={() => setChosen(period)}
                className={`${LINE_BUTTON} min-h-11`}
              >
                {t(period.key)}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
