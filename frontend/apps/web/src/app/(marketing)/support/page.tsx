import type { Metadata } from "next";

import { SupportPage } from "../../../features/support/support-page";
import { generatePageMetadata } from "../../../i18n/metadata";

export function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata("support", undefined, { path: "/support" });
}

export default function Page() {
  return <SupportPage />;
}
