import type { AppDispatch, SupportedCredentials } from "../store/types";
import type { IssuanceEvent } from "../utils/deferred";

import {
  issuanceEventReceived,
  issuanceStarted,
} from "../store/reducers/issuance";

/**
 * Starts tracking the issuance of a credential: the progress is stored in the issuance slice
 * and shown by the {@link IssuanceDetailsSheet}.
 * @param dispatch The Redux dispatch function
 * @param credentialType The type of the credential being issued
 * @returns The callback to pass to the issuance context
 */
export const trackIssuance = (
  dispatch: AppDispatch,
  credentialType: SupportedCredentials,
) => {
  dispatch(issuanceStarted(credentialType));
  return (event: IssuanceEvent) =>
    dispatch(issuanceEventReceived({ credentialType, event }));
};
