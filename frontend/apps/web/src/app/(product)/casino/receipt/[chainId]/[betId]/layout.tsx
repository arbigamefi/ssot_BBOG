import type * as React from "react";
import { notFound } from "next/navigation";

import { parseStrictRequestChainId } from "../../../../../../server/chain";
import { parseBetId } from "../../../../../../server/params";

/** Outside the loading state: once that streams, the page can no longer answer 404. */
export default async function ReceiptLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ betId: string; chainId: string }>;
}) {
  const { betId, chainId } = await params;
  if (!parseBetId(betId) || !parseStrictRequestChainId(chainId)) notFound();
  return children;
}
