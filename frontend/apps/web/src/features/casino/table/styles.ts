// The slip's paper in a game room.

/**
 * The slip's paper. On a phone it is a sheet docked to the bottom of the screen; a finished
 * receipt there keeps a plain edge.
 */
export const SHEET =
  "print-sheet relative rounded-sheet px-6 pt-7 pb-[22px] max-[720px]:table-sheet max-[720px]:px-4 max-[720px]:pt-0 max-[720px]:pb-[calc(12px+env(safe-area-inset-bottom))]";

/** What a closed phone sheet hides: everything but its summary line and its action. */
export const SHEET_FULL = "max-[720px]:group-data-closed/sheet:hidden";

/** The phone sheet's plain edges and padding, for a torn receipt. */
export const SHEET_PHONE =
  "max-[720px]:table-sheet max-[720px]:[mask:none] max-[720px]:px-4 max-[720px]:pt-0 max-[720px]:pb-[calc(12px+env(safe-area-inset-bottom))]";

/** A switch in the room's bar: its icon alone on a phone. */
export const ROOM_CONTROL =
  "inline-flex min-h-11 items-center justify-center gap-2 text-note whitespace-nowrap text-on-carbon-muted hover:text-paper aria-pressed:text-paper max-[720px]:min-w-10 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-paper";
