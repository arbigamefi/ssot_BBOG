"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { formatTokenAmount } from "../assets/format";

export type ResultsDay = { date: string; staked: bigint; result: bigint; total: bigint };

const WIDTH = 600;
const HEIGHT = 180;
const PAD = 6;

function dayLabel(date: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC"
  }).format(new Date(`${date}T00:00:00.000Z`));
}

/**
 * The pool's running result, drawn in ink on paper. Segments are straight: every corner is a real
 * day. The day under the pointer (the last one otherwise) is read out below, so nothing floats
 * over the line.
 */
export function ResultsChart({
  points,
  decimals,
  symbol,
  label
}: {
  points: readonly ResultsDay[];
  decimals: number;
  symbol: string;
  label: string;
}) {
  const t = useTranslations("liquidity.results");
  const locale = useLocale();
  const [hover, setHover] = React.useState<number | null>(null);
  const last = points.length - 1;
  const at = Math.min(hover ?? last, last);
  const day = points[at]!;

  // The zero line is always in view. Values are scaled as integers, so amounts stay exact.
  const totals = points.map((point) => point.total);
  const top = totals.reduce((max, value) => (value > max ? value : max), 0n);
  const bottom = totals.reduce((min, value) => (value < min ? value : min), 0n);
  const span = top - bottom || 1n;
  const x = (index: number) => (last === 0 ? WIDTH / 2 : (index / last) * WIDTH);
  const y = (value: bigint) =>
    PAD + Number(((top - value) * BigInt((HEIGHT - 2 * PAD) * 1000)) / span) / 1000;
  const path = points
    .map(
      (point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.total).toFixed(1)}`
    )
    .join("");
  const signed = (value: bigint) =>
    `${value > 0n ? "+" : value < 0n ? "−" : ""}${formatTokenAmount(value < 0n ? -value : value, decimals, symbol, 2)}`;

  return (
    <figure className="mt-4">
      <div
        data-testid="results-chart"
        className="relative touch-pan-y"
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (box.width === 0) return;
          const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
          setHover(Math.round(ratio * last));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${label}: ${signed(points[last]!.total)}`}
          className="block h-44 w-full overflow-visible"
        >
          <line
            x1="0"
            x2={WIDTH}
            y1={y(0n)}
            y2={y(0n)}
            className="stroke-thermal"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x(at)}
            x2={x(at)}
            y1="0"
            y2={HEIGHT}
            className="stroke-thermal"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={path}
            fill="none"
            className="stroke-ink"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-2.5 -translate-1/2 rounded-full bg-ink"
          style={{ left: `${(x(at) / WIDTH) * 100}%`, top: `${(y(day.total) / HEIGHT) * 100}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-note text-faded">
        <span>{dayLabel(points[0]!.date, locale)}</span>
        <span>{dayLabel(points[last]!.date, locale)}</span>
      </div>
      <figcaption className="mt-4 grid grid-cols-2 gap-x-columns gap-y-2 text-note sm:grid-cols-4">
        {(
          [
            ["day", dayLabel(day.date, locale)],
            ["dayTotal", signed(day.total)],
            ["dayResult", signed(day.result)],
            ["dayStaked", formatTokenAmount(day.staked, decimals, symbol, 2)]
          ] as const
        ).map(([key, value]) => (
          <span key={key}>
            <span className="block text-faded">{t(key)}</span>
            <span className="block font-semibold tabular-nums">{value}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
