import type { Metadata } from "next";

import { generatePageMetadata } from "../../../i18n/metadata";
import { RewardsPageClient } from "./pageClient";

export function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata("rewards", undefined, { path: "/rewards" });
}

export default function RewardsPage() {
  return <RewardsPageClient />;
}
