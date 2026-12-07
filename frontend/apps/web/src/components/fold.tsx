import * as React from "react";
import { PlusIcon } from "@heroicons/react/24/outline";

import { FOCUS_ON_CARBON, FOCUS_ON_PAPER } from "./styles";

const GROUND = {
  paper: { rule: "border-thermal", body: "text-faded", focus: FOCUS_ON_PAPER },
  carbon: { rule: "border-rule-carbon", body: "text-on-carbon-muted", focus: FOCUS_ON_CARBON }
} as const;

type Ground = keyof typeof GROUND;

/** A list of `Fold`s between two rules. */
export function Folds({
  on,
  className = "",
  children
}: {
  on: Ground;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`border-b ${GROUND[on].rule} ${className}`}>{children}</div>;
}

/** A question or a rule by its heading, with the text folded under it. */
export function Fold({
  on,
  id,
  title,
  children
}: {
  on: Ground;
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  const { rule, body, focus } = GROUND[on];
  return (
    <details id={id} className={`group scroll-mt-6 border-t ${rule}`}>
      <summary
        className={`flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 decoration-1 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden ${focus}`}
      >
        <h3 className="text-lede font-semibold text-balance">{title}</h3>
        <PlusIcon
          aria-hidden
          className="size-5 shrink-0 group-open:rotate-45 motion-safe:transition-transform"
        />
      </summary>
      <div className={`max-w-[46em] pr-11 pb-6 ${body}`}>{children}</div>
    </details>
  );
}

/** A slip's small print, folded under its name. */
export function FinePrint({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="mt-4 text-note text-faded">
      <summary className={`w-fit cursor-pointer font-semibold ${FOCUS_ON_PAPER}`}>{title}</summary>
      <div className="mt-2 grid gap-2">{children}</div>
    </details>
  );
}
