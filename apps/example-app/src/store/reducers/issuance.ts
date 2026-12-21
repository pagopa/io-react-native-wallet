import type { CredentialIssuance } from "@pagopa/io-react-native-wallet";

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { IssuanceEvent } from "../../utils/deferred";
import type { RootState, SupportedCredentials } from "../types";

import { instanceReset } from "./instance";
import { sessionReset } from "./session";

/**
 * Progress of the last issuance of a credential, used to show what happened after the credential request
 * (deferred issuance, Access Token refresh, notification to the Issuer).
 */
export interface IssuanceInfo {
  deferred?: {
    interval: number;
    /** Number of requests made to the Deferred Endpoint */
    requests: number;
    transactionId: string;
  };
  /** Error message when the issuance failed */
  error?: string;
  notification?: {
    event: CredentialIssuance.NotificationEvent;
    outcome: "failed" | "sent";
  };
  status: "failed" | "issued" | "pending";
  tokenRefreshed: boolean;
}

export type IssuanceState = Partial<Record<SupportedCredentials, IssuanceInfo>>;

const initialState: IssuanceState = {};

const initialInfo: IssuanceInfo = { status: "pending", tokenRefreshed: false };

const reduceEvent = (
  info: IssuanceInfo,
  event: IssuanceEvent,
): IssuanceInfo => {
  switch (event.type) {
    case "deferred":
      return {
        ...info,
        deferred: {
          interval: event.interval,
          requests: event.requests,
          transactionId: event.transactionId,
        },
      };
    case "failed":
      return { ...info, error: event.message, status: "failed" };
    case "issued":
      return {
        ...info,
        deferred: info.deferred && {
          ...info.deferred,
          requests: event.deferredRequests,
        },
        status: "issued",
      };
    case "notification":
      return {
        ...info,
        notification: { event: event.event, outcome: event.outcome },
      };
    case "token_refreshed":
      return { ...info, tokenRefreshed: true };
  }
};

/**
 * Redux slice for the issuance progress state. It is not persisted.
 */
const issuanceSlice = createSlice({
  extraReducers: (builder) => {
    builder.addCase(instanceReset, () => initialState);
    builder.addCase(sessionReset, () => initialState);
  },
  initialState,
  name: "issuance",
  reducers: {
    issuanceEventReceived: (
      state,
      action: PayloadAction<{
        credentialType: SupportedCredentials;
        event: IssuanceEvent;
      }>,
    ) => {
      const { credentialType, event } = action.payload;
      state[credentialType] = reduceEvent(
        state[credentialType] ?? initialInfo,
        event,
      );
    },
    // Clears the info of the previous issuance of the credential
    issuanceStarted: (state, action: PayloadAction<SupportedCredentials>) => ({
      ...state,
      [action.payload]: undefined,
    }),
  },
});

export const { issuanceEventReceived, issuanceStarted } = issuanceSlice.actions;

export const issuanceReducer = issuanceSlice.reducer;

/**
 * Selects the progress of the last issuance of each credential.
 */
export const selectIssuanceInfo = (state: RootState) => state.issuance;
