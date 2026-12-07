import type { Metadata } from "next";

import { toMetadata } from "../../i18n/metadata";
import { getRequestI18n } from "../../i18n/request";
import type { LegalSlug } from "./content";

export async function generateLegalMetadata(slug: LegalSlug): Promise<Metadata> {
  const { messages } = await getRequestI18n();
  return toMetadata(messages.legal.pages[slug], { path: `/legal/${slug}` });
}
