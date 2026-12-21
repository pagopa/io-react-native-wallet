import {
  Badge,
  IOIcons,
  ModuleCredential,
  useIOToast,
} from "@pagopa/io-app-design-system";
import React, { useCallback, useEffect, useState } from "react";

import type { IssuanceInfo } from "../store/reducers/issuance";
import type { AsyncStatus } from "../store/types";

import { MAX_DEFERRED_ATTEMPTS } from "../utils/deferred";

export type TestScenarioProp = {
  icon: IOIcons;
  isPresent?: boolean;
  /** Badge text shown while loading */
  loadingMessage?: string;
  onPress: () => void;
  successMessage?: string;
  title: string;
} & AsyncStatus;

export default function TestScenario({
  hasError,
  icon,
  isLoading,
  isPresent = false,
  loadingMessage,
  onPress,
  successMessage = "OBTAINED",
  title,
}: TestScenarioProp) {
  const [hasLoaded, setHasLoaded] = useState(false); // This in needed to avoid the error toast to be shown on the first render
  const toast = useIOToast();

  useEffect(() => {
    if (hasError.status && hasLoaded) {
      toast.error(`An error occurred, check the debug info`);
      setHasLoaded(false);
    }
  }, [hasError, hasLoaded, toast]);

  useEffect(() => {
    if (isLoading) {
      setHasLoaded(true);
    }
  }, [isLoading]);

  const getBadge = useCallback((): Badge | undefined => {
    if (isLoading && loadingMessage) {
      return { text: loadingMessage, variant: "highlight" };
    } else if (isPresent) {
      return { text: successMessage, variant: "success" };
    } else if (hasError.status) {
      return { text: "ERROR", variant: "error" };
    } else {
      return undefined;
    }
  }, [hasError, isLoading, isPresent, loadingMessage, successMessage]);

  return (
    <ModuleCredential
      badge={getBadge()}
      icon={icon}
      isFetching={isLoading}
      label={title}
      onPress={onPress}
    />
  );
}

/**
 * Returns the badge messages that describe the progress of a deferred issuance.
 * @param info The progress of the last issuance of the credential
 */
export const getIssuanceBadgeMessages = (
  info: IssuanceInfo | undefined,
): Pick<TestScenarioProp, "loadingMessage" | "successMessage"> => {
  if (!info?.deferred) {
    return {};
  }
  return info.status === "pending"
    ? {
        loadingMessage: `DEFERRED ${info.deferred.attempts}/${MAX_DEFERRED_ATTEMPTS}`,
      }
    : { successMessage: "OBTAINED (DEFERRED)" };
};
