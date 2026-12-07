import * as React from "react";

import { getExplorerAddressUrl } from "../app-shell/chain-registry";
import { shortHex } from "../features/assets/format";
import { FOCUS_ON_PAPER, LINK } from "../features/casino/table-room/styles";

/** Facts on paper, one ruled line each: what it is, and its value at the right. */
export function FactList({ children }: { children: React.ReactNode }) {
  return <dl className="border-b border-thermal">{children}</dl>;
}

export function Fact({
  what,
  note,
  children
}: {
  what: string;
  /** A contract's own name, or another few words under what it is. */
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-baseline gap-x-columns border-t border-thermal py-3">
      <dt>
        {what} {note ? <span className="text-note text-faded max-sm:block">{note}</span> : null}
      </dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

/** An address with its page on the block explorer. */
export function ExplorerAddress({ chainId, address }: { chainId: number; address?: string }) {
  const href = getExplorerAddressUrl(chainId, address);
  if (!href) return shortHex(address);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
    >
      {shortHex(address)}
    </a>
  );
}
