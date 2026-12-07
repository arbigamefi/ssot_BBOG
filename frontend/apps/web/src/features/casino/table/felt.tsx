"use client";

import * as React from "react";

import { PrintedFigure } from "../../../components/printed-figure";
import { fractionDigits, splitAmount, type SignedAmount } from "../../../lib/amount";
import { PaidChips, TableLamp, type SoundSwitch } from "./table-controls";
import type { Table } from "./use-table";

/**
 * The felt every table lies on: the lamp, the lights that go down on all but the result, the house
 * rule printed at the bottom, and the chips paid for a net win.
 */
export function Felt({
  table,
  sound,
  title,
  className,
  hush,
  hushRef,
  rule,
  ruleClassName = "mt-3",
  paidRef,
  paidFrom,
  chips = "",
  children
}: {
  table: Table;
  sound: SoundSwitch;
  title: string;
  className: string;
  /** Where the light stays on while the result is shown. */
  hush: string;
  hushRef?: React.Ref<HTMLDivElement>;
  rule: React.ReactNode;
  ruleClassName?: string;
  /** Where the chips are paid. */
  paidRef: React.RefObject<HTMLElement | null>;
  /** The side they come from. */
  paidFrom?: "centre" | "end";
  /** Their size, where the layout's own chips are small. */
  chips?: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  const { feltRef, hushed, paid } = table;
  return (
    <section
      ref={feltRef}
      aria-labelledby={titleId}
      className={`table-felt @container/felt relative isolate overflow-hidden ${className}`}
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
      {children}
      <p
        className={`text-center text-note leading-snug text-print-soft max-[720px]:text-[12px] ${ruleClassName}`}
      >
        {rule}
      </p>
      {paid ? (
        <div className={`contents ${chips}`}>
          <PaidChips
            key={paid.id}
            count={paid.win.chips}
            feltRef={feltRef}
            spotRef={paidRef}
            sound={sound.engine}
            from={paidFrom}
          />
        </div>
      ) : null}
    </section>
  );
}

/** The net win printed on the felt; nothing otherwise. The slip says it to a screen reader. */
export function NetWin({ table, className }: { table: Table; className: string }) {
  if (!table.paid) return null;
  const { net, big } = table.paid.win;
  const amount = splitAmount(net, table.decimals, Math.max(2, fractionDigits(net, table.decimals)));
  return (
    <p
      aria-hidden="true"
      data-big={big || undefined}
      className={`table-pay-glow leading-none whitespace-nowrap text-print ${className} ${
        big ? "motion-safe:animate-pay-pulse" : "motion-safe:animate-pay-in"
      }`}
    >
      <PrintedFigure value={{ ...amount, sign: "+" }} />
      <small className="ml-1.5 font-text text-note font-semibold">{table.symbol}</small>
    </p>
  );
}

/** One of the bet's figures, printed on the felt under its label: "–" while it is not known. */
export function Figure({
  label,
  value,
  suffix,
  size,
  className = "gap-2 @max-[460px]/felt:gap-1",
  children
}: {
  label: string;
  value?: SignedAmount | null;
  suffix?: string;
  /** The figure's type size. */
  size?: string;
  className?: string;
  /** In place of a printed value. */
  children?: React.ReactNode;
}) {
  return (
    <p className={`grid ${className}`}>
      <span className={figureLabel}>{label}</span>
      {children ?? (
        <span className={`font-print leading-none font-extrabold text-print ${size ?? ""}`}>
          {value ? <PrintedFigure value={value} suffix={suffix} /> : "–"}
        </span>
      )}
    </p>
  );
}

export const figureLabel = "text-note leading-tight text-print-soft @max-[460px]/felt:text-[12px]";
