import { IOToast } from "@pagopa/io-app-design-system";

import type { AppDispatch, SupportedCredentials } from "../store/types";

import {
  issuanceEventReceived,
  issuanceStarted,
} from "../store/reducers/issuance";
import { type IssuanceEvent, MAX_DEFERRED_ATTEMPTS } from "../utils/deferred";

const showIssuanceToast = (
  credentialType: SupportedCredentials,
  event: IssuanceEvent,
) => {
  switch (event.type) {
    case "deferred":
      return IOToast.info(
        `${credentialType}: issuance deferred, request ${event.attempt}/${MAX_DEFERRED_ATTEMPTS} in ${event.interval}s`,
      );
    case "issued":
      return event.deferredRequests > 0
        ? IOToast.success(
            `${credentialType}: issued after ${event.deferredRequests} deferred request(s)`,
          )
        : undefined;
    case "notification":
      return event.outcome === "sent"
        ? IOToast.info(`Issuer notified: ${event.event}`)
        : IOToast.warning(`Unable to notify the Issuer: ${event.event}`);
    case "token_refreshed":
      return IOToast.info("Access Token refreshed");
  }
};

/**
 * Starts tracking the issuance of a credential: the progress is stored in the issuance slice and shown with toasts.
 * @param dispatch The Redux dispatch function
 * @param credentialType The type of the credential being issued
 * @returns The callback to pass to the issuance context
 */
export const trackIssuance = (
  dispatch: AppDispatch,
  credentialType: SupportedCredentials,
) => {
  dispatch(issuanceStarted(credentialType));
  return (event: IssuanceEvent) => {
    dispatch(issuanceEventReceived({ credentialType, event }));
    showIssuanceToast(credentialType, event);
  };
};
