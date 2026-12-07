"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { FOCUS_ON_CARBON, HEADING, LINK, SECTION_GRID } from "../../components/styles";

/** The last thing on the page, and the only one that reads the rewards, so its code comes apart. */
const HouseEdgeSheet = dynamic(() =>
  import("./house-edge-sheet").then((mod) => mod.HouseEdgeSheet)
);

const HREF = { play: "/casino", refer: "/rewards", fund: "/liquidity" } as const;

/**
 * The three ways in: play, refer or fund, beside what becomes of one bet's house edge. While betting
 * is closed there is nothing to refer anyone to, so two.
 */
export function WaysSection({ closed }: { closed: boolean }) {
  const t = useTranslations("home.ways");
  const ways = closed ? (["play", "fund"] as const) : (["play", "refer", "fund"] as const);
  return (
    <section aria-labelledby="home-ways-title" className="bg-carbon py-section text-paper">
      <div className={`${SECTION_GRID} items-start gap-y-10`}>
        <div className="lg:col-span-7">
          <h2 id="home-ways-title" className={`mb-head ${HEADING}`}>
            {t(closed ? "titleClosed" : "title")}
          </h2>
          <ul className="border-b border-rule-carbon">
            {ways.map((way) => (
              <li
                key={way}
                className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-rule-carbon py-6 sm:grid-cols-[6em_minmax(0,1fr)]"
              >
                <h3 className="text-lede font-semibold">{t(`${way}.title`)}</h3>
                <div>
                  <p className="max-w-[34em] text-on-carbon-muted">{t(`${way}.detail`)}</p>
                  <Link href={HREF[way]} className={`mt-3 inline-block ${LINK} ${FOCUS_ON_CARBON}`}>
                    {t(way === "play" && closed ? "play.look" : `${way}.action`)}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="w-full max-w-[420px] lg:col-span-4 lg:col-start-9 lg:justify-self-end">
          <HouseEdgeSheet closed={closed} />
        </div>
      </div>
    </section>
  );
}
