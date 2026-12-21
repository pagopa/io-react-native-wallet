import { useEffect, useRef } from "react";

import type { IssuanceInfo } from "../store/reducers/issuance";
import type { SupportedCredentials } from "../store/types";

import { navigationRef } from "../navigator/navigationRef";
import { selectIssuanceInfo } from "../store/reducers/issuance";
import { useAppSelector } from "../store/utils";

/**
 * Opens the issuance details sheet when the Issuer defers the issuance of a credential.
 * The sheet is opened once for each transaction.
 */
export const useIssuanceDetailsAutoOpen = () => {
  const issuance = useAppSelector(selectIssuanceInfo);
  const openedTransactions = useRef(new Set<string>());

  useEffect(() => {
    const entries = Object.entries(issuance) as [
      SupportedCredentials,
      IssuanceInfo | undefined,
    ][];
    for (const [credentialType, info] of entries) {
      const transactionId = info?.deferred?.transactionId;
      if (
        transactionId &&
        !openedTransactions.current.has(transactionId) &&
        navigationRef.isReady()
      ) {
        openedTransactions.current.add(transactionId);
        navigationRef.navigate("IssuanceDetails", { credentialType });
      }
    }
  }, [issuance]);
};
