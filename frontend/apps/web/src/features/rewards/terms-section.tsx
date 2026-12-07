"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { DIVIDER } from "../casino/table-room/styles";
import { exactAmount } from "../receipt/receipt";
import { useRewardPool, useRewardTerms } from "./useRewards";

const STEPS = ["share", "bet", "claim"] as const;
/** What a reward depends on (`rewards.terms.items` in every locale). */
const TERMS = ["cost", "result", "rebate", "second", "vesting", "locked", "rates"] as const;
/** The example's stake, in whole tokens. */
const EXAMPLE_STAKE = 100n;
const BPS = 10_000n;

export function HowSection({ symbol }: { symbol: string }) {
  const t = useTranslations("rewards.how");
  return (
    <section aria-labelledby="rewards-how-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <h2 id="rewards-how-title" className={`mb-head lg:col-span-8 ${HEADING}`}>
          {t("title")}
        </h2>
        <ol className="grid grid-cols-1 gap-x-columns gap-y-8 md:grid-cols-3 lg:col-span-12">
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-4 border-t border-thermal pt-6">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink leading-none font-extrabold text-ink"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="text-lede font-semibold">{t(`${step}.title`)}</h3>
                <p className="mt-2 max-w-[30em] text-faded">{t(`${step}.detail`, { symbol })}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Where a reward comes from and when it pays, beside one bet's house edge split on paper. */
export function TermsSection() {
  const t = useTranslations("rewards.terms");
  return (
    <section aria-labelledby="rewards-terms-title" className="bg-carbon py-section text-paper">
      <div className={`${SECTION_GRID} gap-y-8 lg:grid-rows-[auto_1fr]`}>
        <h2 id="rewards-terms-title" className={`lg:col-span-7 ${HEADING}`}>
          {t("title")}
        </h2>
        <div className="w-full max-w-[420px] lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1 lg:justify-self-end">
          <ExampleSheet />
        </div>
        <dl className="border-b border-rule-carbon lg:col-span-7 lg:row-start-2">
          {TERMS.map((key) => (
            <div key={key} className="border-t border-rule-carbon py-5">
              <dt className="text-lede font-semibold">{t(`items.${key}.title`)}</dt>
              <dd className="mt-1 max-w-[40em] text-on-carbon-muted">{t(`items.${key}.detail`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function ExampleSheet() {
  const t = useTranslations("rewards.terms.sheet");
  const errors = useTranslations("app.txErrors");
  const locale = useLocale();
  const { release } = useRelease();
  const pool = useRewardPool();
  const { data, error } = useRewardTerms(pool?.poolId);
  const edgeBps = release?.defaultHouseEdgeBps;
  if (!pool || edgeBps == null) return null;

  const stake = EXAMPLE_STAKE * 10n ** BigInt(pool.decimals);
  const edge = (stake * BigInt(edgeBps)) / BPS;
  const money = (value: bigint) => `${exactAmount(value, pool.decimals)} ${pool.symbol}`;
  const percentFormat = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2
  });
  const percent = (bps: number) => percentFormat.format(bps / Number(BPS));
  const share = (bps: number) => money((edge * BigInt(bps)) / BPS);

  return (
    <article
      aria-label={t("label")}
      data-testid="reward-example"
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7 lg:sticky lg:top-8"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("label")}</span>
      </header>
      <dl className="mt-4">
        <Line label={t("bet")} value={money(stake)} />
        <Line label={t("edge", { percent: percent(edgeBps) })} value={money(edge)} />
      </dl>
      <hr className={DIVIDER} />
      {data && !error ? (
        <>
          <p className="font-semibold">{t("of")}</p>
          <dl className="mt-2">
            <Line
              label={t("you", { percent: percent(data.referrerBps) })}
              value={share(data.referrerBps)}
            />
            <Line
              label={t("player", { percent: percent(data.playerBps) })}
              value={share(data.playerBps)}
            />
            <Line
              label={t("second", { percent: percent(data.secondReferrerBps) })}
              value={share(data.secondReferrerBps)}
            />
          </dl>
          <hr className={DIVIDER} />
          <dl className="text-note">
            <Line label={t("vesting")} value={percent(data.holdbackBps)} />
            <Line label={t("over")} value={duration(Number(data.vestingSeconds), locale)} />
            <Line label={t("unlock")} value={money(data.unlockTurnover)} />
          </dl>
        </>
      ) : error ? (
        <p role="alert">{errors("readFailed")}</p>
      ) : (
        <p role="status" className="text-faded">
          {t("loading")}
        </p>
      )}
    </article>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2 py-1">
      <dt>{label}</dt>
      <span aria-hidden="true" className="print-leader" />
      <dd className="text-right font-semibold whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

/** A length of time in its largest whole unit: 24 hours rather than 1 day, 30 days. */
export function duration(seconds: number, locale: string) {
  const [unit, size] =
    seconds >= 172_800 && seconds % 86_400 === 0
      ? (["day", 86_400] as const)
      : seconds >= 3_600
        ? (["hour", 3_600] as const)
        : (["minute", 60] as const);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1
  }).format(seconds / size);
}
