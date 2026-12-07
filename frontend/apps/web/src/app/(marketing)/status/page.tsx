import type { Metadata } from "next";

import { StatusPage } from "../../../features/status/status-page";
import { generatePageMetadata } from "../../../i18n/metadata";

export function generateMetadata(): Promise<Metadata> {
  return generatePageMetadata("status", undefined, { path: "/status" });
}

export default function Page() {
  return <StatusPage />;
}
