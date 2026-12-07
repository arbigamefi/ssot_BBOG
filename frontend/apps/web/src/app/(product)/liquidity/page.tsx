import type { Metadata } from "next";

import { generatePageMetadata } from "../../../i18n/metadata";
import { LiquidityPageClient } from "./pageClient";

export function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata("liquidity", undefined, { path: "/liquidity" });
}

export default function LiquidityPage() {
  return <LiquidityPageClient />;
}
