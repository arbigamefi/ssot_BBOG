/**
 * Single source of truth for overlay stacking. One scale for every layered
 * surface so they stack predictably and never collide:
 *
 *   bottomBanner  cookie consent, PWA install
 *   popover       desktop anchored menus
 *   drawer        mobile nav drawer
 *   sheet         mobile bottom sheets
 *   modal         result / confirmation modals
 *   modalPopover  a popover opened from inside a modal (e.g. share-from-result)
 *   toast         transient notifications
 *   gate          blocking legal surfaces (age/terms, responsible gambling) —
 *                 above everything, including toasts
 */
export const overlayZ = {
  bottomBanner: "z-[50]",
  popover: "z-[60]",
  drawer: "z-[70]",
  sheet: "z-[80]",
  modal: "z-[90]",
  modalPopover: "z-[95]",
  toast: "z-[100]",
  gate: "z-[110]"
} as const;
