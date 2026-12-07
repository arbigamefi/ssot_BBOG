"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { TxResult } from "@ssot/ssot";
import { toast } from "../../components/toaster";

import { txErrorMessage } from "./tx-error-copy";

/**
 * One button's transaction: sent once at a time, and reported as copy. The SDK simulates, sends and
 * waits for the receipt; its English messages and thrown provider text are never shown.
 */
export function useSendTx() {
  const t = useTranslations();
  const [sending, setSending] = React.useState(false);
  const inFlight = React.useRef(false);
  const send = React.useCallback(
    async <R extends TxResult>(
      run: () => Promise<R>,
      success: (result: R) => string,
      /** Keys of page-specific copy for some error codes. */
      errors?: Readonly<Record<string, string>>
    ) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSending(true);
      try {
        const result = await run();
        if (result.ok) toast.success(success(result));
        else toast.error(txErrorMessage(t, result.error, errors));
      } catch {
        toast.error(t("app.txErrors.unknown"));
      } finally {
        inFlight.current = false;
        setSending(false);
      }
    },
    [t]
  );
  return { send, sending };
}
