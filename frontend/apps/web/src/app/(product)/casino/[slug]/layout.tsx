import type * as React from "react";
import { notFound } from "next/navigation";

import { isGameSlug } from "../../../../features/casino/games";

/** Outside the loading state: once that streams, the page can no longer answer 404. */
export default async function GameRoomLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  if (!isGameSlug((await params).slug)) notFound();
  return children;
}
