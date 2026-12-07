"use client";

import * as React from "react";
import type { DomainError, PlaceBetInput } from "@ssot/ssot";
import type { SSOTSDK } from "@ssot/ssot/sdk";

import { isUnconfirmed } from "./bet-error";
import { IDLE, reducePlacing } from "./placing";

/** Loaded only when something fails: the SDK's code is not part of a room's first load. */
async function classify(error: unknown) {
  const { toDomainError } = await import("@ssot/ssot/sdk");
  return toDomainError(error);
}

const CHANGED: DomainError = {
  code: "BET_CONTEXT_CHANGED",
  message: "The wallet, network or bet changed",
  severity: "warning"
};

const keyOf = (input: PlaceBetInput | null) =>
  JSON.stringify(input, (_, value) => (typeof value === "bigint" ? value.toString() : value));

/**
 * Places the bet on the slip. Every bet is checked afresh, and dropped when the wallet, the network
 * or the slip changes before it is signed. A transaction that may have gone through never becomes a
 * second bet.
 */
export function usePlaceBet({
  sdk,
  input
}: {
  sdk: SSOTSDK | undefined;
  /** The bet on the slip; null while it cannot be placed. */
  input: PlaceBetInput | null;
}) {
  const [placing, dispatch] = React.useReducer(reducePlacing, IDLE);
  const [lookingUp, setLookingUp] = React.useState(false);

  const latest = React.useRef({ sdk, input, placing });
  latest.current = { sdk, input, placing };
  const inRoom = React.useRef(false);
  React.useEffect(() => {
    inRoom.current = true;
    return () => {
      inRoom.current = false;
    };
  }, []);
  /** Two clicks can come before the first has rendered. */
  const busy = React.useRef(false);

  const placeBet = React.useCallback(async () => {
    const { sdk, input, placing } = latest.current;
    if (busy.current || !sdk?.account || !input) return;
    if (placing.status !== "idle" && placing.status !== "failed") return;
    if (isUnconfirmed(placing.error)) return;

    const key = keyOf(input);
    const unchanged = () =>
      inRoom.current && latest.current.sdk === sdk && keyOf(latest.current.input) === key;

    busy.current = true;
    dispatch({ type: "check" });
    try {
      const plan = await sdk.gameHub
        .planPlaceBet(input)
        .catch(async (error: unknown) => ({ error: await classify(error) }));
      if ("error" in plan) return dispatch({ type: "fail", error: plan.error });
      if (!unchanged()) return dispatch({ type: "fail", error: CHANGED });

      dispatch({ type: "sign", plan });
      try {
        const result = await sdk.gameHub.executePlan(plan, (stage) => {
          if (!unchanged())
            throw Object.assign(new Error(CHANGED.message), { name: "BetContextChangedError" });
          dispatch({ type: "stage", stage });
        });
        dispatch({ type: "sent", result });
      } catch (thrown) {
        const error = await classify(thrown);
        // It may have been sent.
        const unknown = error.code === "RPC_ERROR" || error.code === "UNKNOWN";
        dispatch({
          type: "fail",
          error: unknown ? { ...error, code: "TX_STATUS_UNKNOWN", retryable: false } : error
        });
      }
    } finally {
      busy.current = false;
    }
  }, []);

  /** Looks for the bet in the transaction that was sent. */
  const lookUp = React.useCallback(async () => {
    const { sdk, placing } = latest.current;
    const { txHash } = placing;
    if (!sdk || !txHash) return;
    const details = { ...placing.error?.details, action: "PLACE_BET", txHash };
    setLookingUp(true);
    dispatch({ type: "lookUp" });
    try {
      const found = await sdk.gameHub.reconcilePlaceBetTx(txHash);
      if (found.ok) dispatch({ type: "found", betId: found.betId });
      else
        dispatch({
          type: "notFound",
          error: { ...found.error, details: { ...found.error.details, ...details } }
        });
    } catch {
      dispatch({
        type: "notFound",
        error: {
          code: "TX_STATUS_UNKNOWN",
          message: "The transaction could not be read",
          severity: "warning",
          retryable: false,
          details
        }
      });
    } finally {
      setLookingUp(false);
    }
  }, []);

  const reset = React.useCallback(() => dispatch({ type: "reset" }), []);

  return { placing, placeBet, lookUp, lookingUp, reset };
}
