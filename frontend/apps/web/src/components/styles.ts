// Class strings every Carbon copy page shares (docs/design/01-brand.md).

export const FOCUS_ON_PAPER =
  "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ink";
export const FOCUS_ON_CARBON =
  "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-paper";
export const LINK = "font-semibold underline decoration-1 underline-offset-4";

/** An outlined ink button on paper. */
export const LINE_BUTTON = `inline-grid min-h-10 place-items-center rounded-print whitespace-nowrap border border-ink px-3 text-note font-semibold text-ink hover:bg-ink hover:text-paper disabled:cursor-default disabled:border-thermal disabled:text-thermal disabled:hover:bg-transparent ${FOCUS_ON_PAPER}`;

/** The slip's main button: filled ink, or a quiet outline while it waits. */
export const MAIN_BUTTON = `flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-print border border-transparent bg-ink px-4 text-center leading-tight font-semibold text-balance text-paper hover:bg-ink-bright disabled:cursor-default disabled:bg-transparent disabled:border-faded disabled:text-faded ${FOCUS_ON_PAPER}`;

export const DIVIDER = "my-4 border-0 border-t-2 border-dashed border-thermal";

/** Every section sits on one 12-column grid inside the page width. */
export const SECTION_GRID =
  "mx-auto box-content grid max-w-page grid-cols-1 gap-x-columns px-gutter lg:grid-cols-12";
export const HEADING = "text-heading font-extrabold text-balance break-keep";

/** The one filled button on carbon is paper; ink never sits on carbon. */
export const PAPER_BUTTON = `inline-grid min-h-12 place-items-center rounded-print bg-paper px-5 font-semibold whitespace-nowrap text-ink hover:bg-on-carbon-muted ${FOCUS_ON_CARBON}`;
export const OUTLINE_ON_CARBON = `inline-grid min-h-12 place-items-center rounded-sheet border border-current px-5 font-semibold whitespace-nowrap text-paper hover:bg-paper hover:text-ink ${FOCUS_ON_CARBON}`;
