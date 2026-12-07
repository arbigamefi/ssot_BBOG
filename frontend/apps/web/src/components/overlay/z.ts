/**
 * Single source of truth for overlay stacking:
 *
 *   bottomStrip  cookie choice, app install
 *   gate         dialogs (entry gate, responsible gambling), above everything, toasts (z-100) included
 */
export const overlayZ = {
  bottomStrip: "z-[50]",
  gate: "z-[110]"
} as const;
