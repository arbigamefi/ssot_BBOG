"use client";

import * as React from "react";

import { useFocusTrap } from "../../app-shell/a11y/useFocusTrap";

const openOverlays: symbol[] = [];
const scrollLocks = new Set<symbol>();
let unlockedOverflow = "";

export function useOverlayController<T extends HTMLElement>({
  lockScroll = false,
  onClose,
  open,
  trapFocus = false
}: {
  lockScroll?: boolean;
  onClose: () => void;
  open: boolean;
  trapFocus?: boolean;
}) {
  const panelRef = useFocusTrap<T>(open && trapFocus);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (!open || !lockScroll) return;
    const token = Symbol();
    if (scrollLocks.size === 0) unlockedOverflow = document.body.style.overflow;
    scrollLocks.add(token);
    document.body.style.overflow = "hidden";
    return () => {
      scrollLocks.delete(token);
      if (scrollLocks.size === 0) document.body.style.overflow = unlockedOverflow;
    };
  }, [lockScroll, open]);

  React.useEffect(() => {
    if (!open) return;
    const token = Symbol();
    openOverlays.push(token);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && openOverlays.at(-1) === token) {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const index = openOverlays.indexOf(token);
      if (index !== -1) openOverlays.splice(index, 1);
    };
  }, [open]);

  return { panelRef };
}
