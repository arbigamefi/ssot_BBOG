import type { Metadata } from "next";

import { OpsPage } from "../../../features/ops/ops-page";
import { generatePageMetadata } from "../../../i18n/metadata";

export function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata("ops", undefined, { noindex: true });
}

export default function Page() {
  return <OpsPage />;
}
