"use client";

import * as React from "react";

import { PrintedFigure } from "../../../components/printed-figure";
import { useKenoCopy } from "./keno-copy";
import { hitMultiplier, hitOdds, MAX_PICKS, paysMore } from "./keno-rules";

/**
 * The pay strip printed on the felt: for the numbers picked, a column for each number of hits,
 * with what it pays per round after the house edge and how often it comes up. A pay below the
 * stake is printed soft, so a partial refund never reads as a win. The column a result hits
 * lights; a net win's chips are paid onto it (`paidRef`). Before a pick a wide felt prints it
 * blank, so the board does not move with the first one.
 */
export function KenoPaystrip({
  picked,
  houseEdgeBps,
  now,
  paidRef
}: {
  picked: number;
  houseEdgeBps: number | undefined;
  /** The number of hits a result lit, and whether it paid more than the stake. */
  now: { hits: number; win: boolean } | null;
  paidRef: React.RefObject<HTMLSpanElement>;
}) {
  const { t } = useKenoCopy();
  const columns = Array.from({ length: (picked || MAX_PICKS) + 1 }, (_, hits) => hits);
  const blank = picked < 1;
  const lit = (hits: number) =>
    now?.hits === hits ? { "data-now": "", "data-win": now.win ? "" : undefined } : {};
  return (
    <table
      data-empty={blank || undefined}
      className="table-paystrip mt-3 max-[720px]:data-empty:hidden @max-[460px]/felt:mt-3.5"
    >
      <caption className="sr-only">{t("table.paystrip")}</caption>
      <tbody>
        <tr data-row="hits">
          <th scope="row">{t("table.rows.hits")}</th>
          {columns.map((hits) => (
            <td key={hits} {...lit(hits)}>
              {hits}
            </td>
          ))}
        </tr>
        <tr data-row="pays">
          <th scope="row">{t("table.rows.pays")}</th>
          {columns.map((hits) => (
            <td
              key={hits}
              data-under={
                blank || houseEdgeBps == null || !paysMore(picked, hits, houseEdgeBps) || undefined
              }
              className="relative"
              {...lit(hits)}
            >
              {now?.hits === hits && now.win ? (
                <span
                  ref={paidRef}
                  aria-hidden="true"
                  className="absolute bottom-full left-1/2 size-(--chip-size) -translate-x-1/2"
                />
              ) : null}
              <b>
                {blank || houseEdgeBps == null ? (
                  "–"
                ) : (
                  <PrintedFigure value={hitMultiplier(picked, hits, houseEdgeBps)} suffix="×" />
                )}
              </b>
            </td>
          ))}
        </tr>
        <tr data-row="odds">
          <th scope="row">{t("table.rows.odds")}</th>
          {columns.map((hits) => {
            if (blank) return <td key={hits}>–</td>;
            const odds = hitOdds(picked, hits);
            return (
              <td key={hits} {...lit(hits)}>
                {odds.kind === "percent"
                  ? t("table.percent", { value: odds.value })
                  : t("table.oneIn", { n: odds.value })}
              </td>
            );
          })}
        </tr>
      </tbody>
    </table>
  );
}
