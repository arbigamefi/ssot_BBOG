"use client";

import * as React from "react";

import { cn } from "../../lib/utils";

type ToastId = string | number;
type ToastTone = "success" | "error" | "warning" | "info" | "loading";

type ToastOptions = {
  description?: React.ReactNode;
  duration?: number;
  id?: ToastId;
};

type ToastRecord = ToastOptions & {
  id: ToastId;
  message: string;
  tone: ToastTone;
};

type ToastEventDetail =
  | ({ type: "show" } & ToastRecord)
  | {
      id?: ToastId;
      type: "dismiss";
    };

export type ToasterProps = {
  className?: string;
  /** The name of the button that closes a message. */
  closeLabel: string;
};

const TOAST_EVENT = "ssot-ui-toast";
const DEFAULT_DURATION_MS = 4_000;

let toastSequence = 0;

function nextToastId(): string {
  toastSequence += 1;
  return `ssot-toast-${Date.now()}-${toastSequence}`;
}

function emitToast(detail: ToastEventDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastEventDetail>(TOAST_EVENT, { detail }));
}

function showToast(tone: ToastTone, message: string, options?: ToastOptions): ToastId {
  const id = options?.id ?? nextToastId();
  emitToast({ ...options, id, message, tone, type: "show" });
  return id;
}

export const toast = {
  dismiss(id?: ToastId) {
    emitToast({ id, type: "dismiss" });
  },
  error(message: string, options?: ToastOptions) {
    return showToast("error", message, options);
  },
  info(message: string, options?: ToastOptions) {
    return showToast("info", message, options);
  },
  loading(message: string, options?: ToastOptions) {
    return showToast("loading", message, options);
  },
  success(message: string, options?: ToastOptions) {
    return showToast("success", message, options);
  },
  warning(message: string, options?: ToastOptions) {
    return showToast("warning", message, options);
  }
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === "loading") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    );
  }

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

function removeToast(toasts: ToastRecord[], id?: ToastId) {
  if (id === undefined) return [];
  return toasts.filter((toastItem) => toastItem.id !== id);
}

/** Messages on carbon, bottom right. The icon and the words tell a failure from a success, not colour. */
export function Toaster({ className, closeLabel }: ToasterProps) {
  const [toasts, setToasts] = React.useState<ToastRecord[]>([]);

  React.useEffect(() => {
    const controller = new AbortController();

    window.addEventListener(
      TOAST_EVENT,
      (event) => {
        const detail = (event as CustomEvent<ToastEventDetail>).detail;
        if (detail.type === "dismiss") {
          setToasts((current) => removeToast(current, detail.id));
          return;
        }

        setToasts((current) => {
          const next = current.filter((toastItem) => toastItem.id !== detail.id);
          return [...next, detail].slice(-4);
        });

        if (detail.tone !== "loading") {
          window.setTimeout(() => {
            setToasts((current) => removeToast(current, detail.id));
          }, detail.duration ?? DEFAULT_DURATION_MS);
        }
      },
      { signal: controller.signal }
    );

    return () => controller.abort();
  }, []);

  return (
    <div
      aria-live="polite"
      aria-relevant="additions removals"
      className={cn(
        "pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3 font-text",
        className
      )}
    >
      {toasts.map((toastItem) => (
        <div
          key={toastItem.id}
          className="pointer-events-auto rounded-sheet border border-rule-carbon bg-carbon-deep p-4 text-note text-paper"
        >
          <div className="flex items-start gap-3">
            <span className="shrink-0 text-on-carbon-muted">
              <ToastIcon tone={toastItem.tone} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{toastItem.message}</div>
              {toastItem.description ? (
                <div className="mt-1 text-on-carbon-muted">{toastItem.description}</div>
              ) : null}
            </div>
            {toastItem.tone !== "loading" ? (
              <button
                type="button"
                className="-m-3 grid size-11 shrink-0 place-items-center rounded-print text-on-carbon-muted hover:text-paper focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-paper"
                aria-label={closeLabel}
                onClick={() => setToasts((current) => removeToast(current, toastItem.id))}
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
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
