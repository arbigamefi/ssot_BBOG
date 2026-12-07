"use client";

import * as React from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { FOCUS_ON_PAPER } from "../../features/casino/table-room/styles";
import { useOverlayController } from "./use-overlay-controller";
import { overlayZ } from "./z";

const stay = () => {};

/**
 * A dialog printed on a paper slip over the darkened page. Without `onClose` it blocks: nothing but
 * its own buttons ends it.
 */
export function SlipDialog({
  title,
  lede,
  onClose,
  closeLabel,
  children
}: {
  title: string;
  lede?: string;
  onClose?: () => void;
  closeLabel?: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  const { panelRef } = useOverlayController<HTMLDivElement>({
    lockScroll: true,
    onClose: onClose ?? stay,
    open: true,
    trapFocus: true
  });

  return (
    <div className={`fixed inset-0 overflow-y-auto bg-carbon-deep/95 font-text ${overlayZ.gate}`}>
      <div className="grid min-h-full place-items-center px-4 py-8">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="print-sheet scheme-light relative w-full max-w-[480px] rounded-sheet px-6 pt-7 pb-6 text-body md:px-8 md:pt-8"
        >
          <h2
            id={titleId}
            className="pr-12 text-[1.625rem] leading-tight font-extrabold text-balance"
          >
            {title}
          </h2>
          {lede ? <p className="mt-3 text-carbon">{lede}</p> : null}
          {children}
          {onClose ? (
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose}
              className={`absolute top-5 right-4 grid size-11 place-items-center rounded-print md:top-6 md:right-6 ${FOCUS_ON_PAPER}`}
            >
              <XMarkIcon aria-hidden className="size-6" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
