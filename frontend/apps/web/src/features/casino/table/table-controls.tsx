"use client";

import * as React from "react";

import { reducedMotion } from "../../../lib/reduced-motion";
import type { TableSound } from "./table-sound";

/**
 * Chips slide from the house's side of the felt onto the bet that won, centred on it, and stay
 * there. Dice pays from the top centre; roulette from the top right, where the wheel is not.
 */
export function PaidChips({
  count,
  feltRef,
  spotRef,
  sound,
  from = "centre"
}: {
  count: number;
  feltRef: React.RefObject<HTMLElement | null>;
  spotRef: React.RefObject<HTMLElement | null>;
  sound: React.RefObject<TableSound | null>;
  from?: "centre" | "end";
}) {
  const layerRef = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const layer = layerRef.current;
    const felt = feltRef.current;
    if (!layer || !felt) return;
    const chips = Array.from(layer.children) as HTMLElement[];
    const place = () => {
      const spot = spotRef.current?.getBoundingClientRect();
      const box = felt.getBoundingClientRect();
      if (!spot) return null;
      const size = chips[0]?.offsetWidth || spot.width;
      const x = spot.left - (box.left + felt.clientLeft) + spot.width / 2 - size / 2;
      const y = spot.top - (box.top + felt.clientTop) + spot.height / 2 - size / 2;
      chips.forEach((chip, k) => {
        chip.style.transform = `translate(${x + (k % 2 ? 1 : -1)}px, ${y - 4 * (k + 1)}px)`;
      });
      return size;
    };
    const size = place();
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    if (size != null && !reducedMotion()) {
      const fromX = from === "end" ? felt.clientWidth - size - 24 : felt.clientWidth / 2 - size / 2;
      chips.forEach((chip, k) => {
        const spread = (k - (count - 1) / 2) * 14;
        chip.animate?.(
          [
            { transform: `translate(${fromX + spread}px, ${-size - 8}px)` },
            { transform: chip.style.transform }
          ],
          {
            duration: 560,
            delay: 120 + k * 110,
            easing: "cubic-bezier(.2, .8, .3, 1)",
            fill: "backwards"
          }
        );
        timers.push(setTimeout(() => sound.current?.clink(k), 120 + k * 110 + 540));
      });
    } else {
      sound.current?.clink(0);
    }
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the chips are paid once, when they mount
  }, []);

  return (
    <div ref={layerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-5">
      {Array.from({ length: count }, (_, k) => (
        <i key={k} className="table-chip absolute top-0 left-0" />
      ))}
    </div>
  );
}

/** The lamp over the felt: brighter while it is all that is lit, warm for a net win. */
export function TableLamp({ hushed, win }: { hushed: boolean; win: { big: boolean } | null }) {
  return (
    <div
      aria-hidden="true"
      className={`table-lamp pointer-events-none absolute inset-[-24%_8%_28%] -z-10 motion-safe:transition-[filter] motion-safe:duration-400 ${
        hushed ? "motion-safe:brightness-200" : ""
      } ${win ? (win.big ? "motion-safe:animate-lamp-warm-big" : "motion-safe:animate-lamp-warm") : ""}`}
    />
  );
}
