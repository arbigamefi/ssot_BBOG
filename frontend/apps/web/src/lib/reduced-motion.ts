/** True under reduced motion, and before the page can tell. */
export const reducedMotion = () =>
  typeof window === "undefined" ||
  (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true);
