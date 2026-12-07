// Class strings every Carbon copy page shares (docs/design/01-brand.md).

import { FOCUS_ON_CARBON } from "../features/casino/table-room/styles";


/** Every section sits on one 12-column grid inside the page width. */
export const SECTION_GRID =
  "mx-auto box-content grid max-w-page grid-cols-1 gap-x-columns px-gutter lg:grid-cols-12";
export const HEADING = "text-heading font-extrabold text-balance break-keep";

/** The one filled button on carbon is paper; ink never sits on carbon. */
export const PAPER_BUTTON = `inline-grid min-h-12 place-items-center rounded-print bg-paper px-5 font-semibold whitespace-nowrap text-ink hover:bg-on-carbon-muted ${FOCUS_ON_CARBON}`;
export const OUTLINE_ON_CARBON = `inline-grid min-h-12 place-items-center rounded-sheet border border-current px-5 font-semibold whitespace-nowrap text-paper hover:bg-paper hover:text-ink ${FOCUS_ON_CARBON}`;
