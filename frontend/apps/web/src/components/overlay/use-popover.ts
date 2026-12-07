"use client";

import * as React from "react";

/**
 * A control that opens a small panel over the page (the disclosure pattern): a click outside,
 * Escape or moving focus away closes it, and Escape returns focus to the control.
 */
export function usePopover<T extends HTMLElement = HTMLDivElement>() {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<T | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const panelId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const onBlur = React.useCallback((event: React.FocusEvent<T>) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }, []);

  const triggerProps = {
    ref: triggerRef,
    type: "button" as const,
    "aria-expanded": open,
    "aria-controls": panelId,
    onClick: () => setOpen((value) => !value)
  };

  return { open, close: () => setOpen(false), rootRef, onBlur, panelId, triggerProps };
}
