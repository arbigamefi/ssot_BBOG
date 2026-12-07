import * as React from "react";

/** A term and its amount on paper, joined by a dotted leader. In a `<dl>`. */
export function LeaderLine({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div className="flex items-baseline gap-2 py-1">
      <dt>{label}</dt>
      <span aria-hidden="true" className="print-leader" />
      <dd className="text-right font-semibold whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}
