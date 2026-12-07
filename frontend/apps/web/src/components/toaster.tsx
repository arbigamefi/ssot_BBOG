"use client";

import * as React from "react";

type ToastTone = "success" | "error" | "warning" | "info";

type ToastOptions = {
  duration?: number;
  /** A message with the id of one on screen takes its place. */
  id?: string;
};

type ToastRecord = { id: string; message: string; tone: ToastTone; duration: number };

const TOAST_EVENT = "agf-toast";
const DEFAULT_DURATION_MS = 4_000;

let sequence = 0;

const show = (tone: ToastTone) => (message: string, options?: ToastOptions) => {
  if (typeof window === "undefined") return;
  sequence += 1;
  window.dispatchEvent(
    new CustomEvent<ToastRecord>(TOAST_EVENT, {
      detail: {
        id: options?.id ?? `toast-${sequence}`,
        message,
        tone,
        duration: options?.duration ?? DEFAULT_DURATION_MS
      }
    })
  );
};

export const toast = {
  error: show("error"),
  info: show("info"),
  success: show("success"),
  warning: show("warning")
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  const path =
    tone === "success"
      ? "M4.5 12.75l6 6 9-13.5"
      : tone === "error"
        ? "M6 18L18 6M6 6l12 12"
        : tone === "warning"
          ? "M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
          : "M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M12 8h.01";

  return (
    <svg
      aria-hidden="true"
      className="mt-0.5 h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  );
}

/** Messages on carbon, bottom right. The icon and the words tell a failure from a success, not colour. */
export function Toaster({
  closeLabel
}: {
  /** The name of the button that closes a message. */ closeLabel: string;
}) {
  const [toasts, setToasts] = React.useState<ToastRecord[]>([]);
  const remove = (id: string) => setToasts((current) => current.filter((item) => item.id !== id));

  React.useEffect(() => {
    const onToast = (event: Event) => {
      const { detail } = event as CustomEvent<ToastRecord>;
      setToasts((current) =>
        [...current.filter((item) => item.id !== detail.id), detail].slice(-4)
      );
      window.setTimeout(() => remove(detail.id), detail.duration);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  return (
    <div
      aria-live="polite"
      aria-relevant="additions removals"
      className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3 font-text"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          className="pointer-events-auto rounded-sheet border border-rule-carbon bg-carbon-deep p-4 text-note text-paper"
        >
          <div className="flex items-start gap-3">
            <span className="shrink-0 text-on-carbon-muted">
              <ToastIcon tone={item.tone} />
            </span>
            <p className="min-w-0 flex-1 font-semibold">{item.message}</p>
            <button
              type="button"
              className="-m-3 grid size-11 shrink-0 place-items-center rounded-print text-on-carbon-muted hover:text-paper focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-paper"
              aria-label={closeLabel}
              onClick={() => remove(item.id)}
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
