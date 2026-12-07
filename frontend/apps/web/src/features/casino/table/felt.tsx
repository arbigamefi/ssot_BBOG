"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { PrintedFigure } from "../../../components/printed-figure";
import { fractionDigits, splitAmount, type SignedAmount } from "../../../lib/amount";
import { useSound } from "./sound";
import { PaidChips, TableLamp } from "./table-controls";
import type { Table } from "./use-table";

/**
 * The felt every table lies on, laid out the same for every game: the bet's figures on the left and
 * the last results on the right, the game between them, then the dealer's call and, along the
 * player's edge, the betting layout. Over it hang the lamp, the lights that go down on all but the
 * result, and the chips paid for a net win.
 */
export function Felt({
  table,
  title,
  hush,
  hushRef,
  figures,
  results,
  stage,
  wide = false,
  status,
  action,
  paidRef,
  paidFrom,
  chips = "",
  className = "",
  children
}: {
  table: Table;
  title: string;
  /** Where the light stays on while the result is shown. */
  hush: string;
  hushRef?: React.Ref<HTMLDivElement>;
  /** The bet's figures, `Figure` each. */
  figures: React.ReactNode;
  /** The last results, in a `LastResults`. */
  results: React.ReactNode;
  /** The game itself: the wheel, the lane, the hands. */
  stage: React.ReactNode;
  /** The game takes the felt's whole width, under the figures rather than between them. */
  wide?: boolean;
  /** What the dealer calls. The slip says it to a screen reader. */
  status: React.ReactNode;
  /** A switch beside the call: "Clear chips". */
  action?: React.ReactNode;
  /** Where the chips are paid. */
  paidRef: React.RefObject<HTMLElement | null>;
  /** The side they come from. */
  paidFrom?: "centre" | "end";
  /** Their size, where the layout's own chips are small. */
  chips?: string;
  /** Sets `--stage`, the width of a stage between the figures, or `--results`, the list's. */
  className?: string;
  /** The betting layout. */
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  const { feltRef, hushed, paid } = table;
  const { engine } = useSound();
  return (
    <section
      ref={feltRef}
      aria-labelledby={titleId}
      className={`table-felt @container/felt relative isolate flex min-h-[610px] flex-col overflow-hidden px-8 pt-7 pb-8 max-[720px]:min-h-0 max-[720px]:px-3 max-[720px]:pt-4 max-[720px]:pb-4 ${className}`}
    >
      <h2 id={titleId} className="sr-only">
        {title}
      </h2>
      <TableLamp hushed={hushed} win={paid?.win ?? null} />
      <div
        ref={hushRef}
        aria-hidden="true"
        data-on={hushed || undefined}
        className={`table-hush absolute z-6 ${hush}`}
      />
      <div
        data-wide={wide || undefined}
        className="grid flex-1 grid-cols-[minmax(0,1fr)_minmax(0,var(--stage))_minmax(0,1fr)] gap-x-5 gap-y-3 data-wide:grid-cols-[minmax(0,1fr)_auto] data-wide:grid-rows-[auto_1fr] @max-[620px]/felt:grid-cols-[minmax(0,auto)_minmax(var(--results,64px),1fr)]! @max-[620px]/felt:grid-rows-[auto_1fr] @max-[460px]/felt:gap-x-2"
      >
        <div
          className={`col-start-1 row-start-1 flex content-start items-start gap-x-8 gap-y-4 @max-[620px]/felt:flex-row @max-[620px]/felt:items-end @max-[460px]/felt:gap-x-3 ${
            wide ? "@max-[460px]/felt:flex-wrap @max-[460px]/felt:gap-y-2" : "flex-col"
          }`}
        >
          {figures}
        </div>
        <div className="-col-end-1 row-start-1 min-w-0 justify-self-end @max-[260px]/felt:hidden">
          {results}
        </div>
        <div
          className={`relative min-w-0 self-center justify-self-stretch @max-[620px]/felt:col-span-full @max-[620px]/felt:col-start-1 @max-[620px]/felt:row-start-2 @max-[620px]/felt:mx-auto @max-[620px]/felt:w-full ${
            wide
              ? "col-span-full row-start-2"
              : "col-start-2 row-start-1 @max-[620px]/felt:max-w-(--stage)"
          }`}
        >
          {stage}
        </div>
      </div>
      <div className="my-2 grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-4 @max-[620px]/felt:my-1 @max-[620px]/felt:grid-cols-[minmax(0,1fr)_auto]">
        <div className="col-start-2 flex max-w-[36em] items-center justify-center gap-x-4 text-center @max-[620px]/felt:col-start-1 @max-[620px]/felt:justify-start @max-[620px]/felt:text-left">
          <NetWin table={table} />
          <p
            aria-hidden="true"
            className={`text-note leading-snug text-print-soft ${paid ? "@max-[620px]/felt:hidden" : ""}`}
          >
            {status}
          </p>
        </div>
        <div className="col-start-3 justify-self-end @max-[620px]/felt:col-start-2">{action}</div>
      </div>
      {children}
      {paid ? (
        <div className={`contents ${chips}`}>
          <PaidChips
            key={paid.id}
            count={paid.win.chips}
            feltRef={feltRef}
            spotRef={paidRef}
            sound={engine}
            from={paidFrom}
          />
        </div>
      ) : null}
    </section>
  );
}

/** The net win printed on the felt; nothing otherwise. The slip says it to a screen reader. */
function NetWin({ table }: { table: Table }) {
  if (!table.paid) return null;
  const { net, big } = table.paid.win;
  const amount = splitAmount(net, table.decimals, Math.max(2, fractionDigits(net, table.decimals)));
  return (
    <p
      aria-hidden="true"
      data-big={big || undefined}
      className={`table-pay-glow text-[34px] leading-none whitespace-nowrap text-print @max-[460px]/felt:text-[28px] ${
        big ? "motion-safe:animate-pay-pulse" : "motion-safe:animate-pay-in"
      }`}
    >
      <PrintedFigure value={{ ...amount, sign: "+" }} />
      <small className="ml-1.5 font-text text-note font-semibold">{table.symbol}</small>
    </p>
  );
}

const LABEL = "text-note leading-tight text-print-soft @max-[460px]/felt:text-[12px]";

/** One of the bet's figures, printed on the felt under its label: "–" while it is not known. */
export function Figure({
  label,
  value,
  suffix,
  children
}: {
  label: string;
  value?: SignedAmount | null;
  suffix?: string;
  /** In place of a printed value. */
  children?: React.ReactNode;
}) {
  return (
    <p className="grid gap-2 @max-[460px]/felt:gap-1">
      <span className={LABEL}>{label}</span>
      <span className="font-print text-[30px] leading-none font-extrabold whitespace-nowrap text-print @max-[460px]/felt:text-[22px]">
        {children ?? (value ? <PrintedFigure value={value} suffix={suffix} /> : "–")}
      </span>
    </p>
  );
}

/** The last results on this visit, newest first, an `<li>` each. */
export function LastResults({
  className = "-m-1 flex max-h-[102px] list-none flex-wrap justify-end gap-1.5 overflow-hidden p-1 @max-[620px]/felt:max-h-[38px]",
  children
}: {
  /** The list, when it is not a row of small marks: baccarat's bead road. */
  className?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("casino.table");
  const id = React.useId();
  return (
    <div className="grid justify-items-end gap-2 text-right @max-[460px]/felt:gap-1">
      <p id={id} className={`${LABEL} @max-[460px]/felt:sr-only`}>
        {t("results")}
      </p>
      <ol aria-labelledby={id} className={className}>
        {React.Children.count(children) > 0 ? (
          children
        ) : (
          <li className="text-note text-print-soft @max-[460px]/felt:sr-only">{t("noResults")}</li>
        )}
      </ol>
    </div>
  );
}

/** A switch printed on the felt, beside the dealer's call. */
export function FeltButton(props: Omit<React.ComponentProps<"button">, "type" | "className">) {
  return (
    <button
      type="button"
      className="h-8 rounded-full border border-print-faint px-3.5 text-note whitespace-nowrap text-print-soft hover:text-print focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper disabled:opacity-40 @max-[460px]/felt:px-3 @max-[460px]/felt:text-[12px]"
      {...props}
    />
  );
}
