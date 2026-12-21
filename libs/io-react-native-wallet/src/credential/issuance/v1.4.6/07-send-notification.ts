import {
  NotificationError as SdkNotificationError,
  sendNotification as sdkSendNotification,
} from "@pagopa/io-wallet-oid4vci";
import { ValidationError as SdkValidationError } from "@pagopa/io-wallet-utils";

import type { IssuanceApi } from "../api";

import { sdkConfigV1_4 } from "../../../utils/config";
import {
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ValidationFailed,
} from "../../../utils/errors";
import { Logger, LogLevel } from "../../../utils/logging";
import { createAccessTokenDPoP } from "./05-obtain-credential";

export const sendNotification: IssuanceApi["sendNotification"] = async (
  issuerConf,
  accessToken,
  { event, eventDescription, notificationId },
  context,
) => {
  const { appFetch = fetch, dPopSigner } = context;
  const notificationEndpoint = issuerConf.notification_endpoint;

  if (!notificationEndpoint) {
    throw new ValidationFailed({
      message:
        "The Credential Issuer does not support the Notification Endpoint",
    });
  }

  const dPoP = await createAccessTokenDPoP(
    dPopSigner,
    accessToken.access_token,
    notificationEndpoint,
  );

  await sdkSendNotification({
    accessToken: accessToken.access_token,
    callbacks: { fetch: appFetch },
    config: sdkConfigV1_4,
    dPoP,
    event,
    eventDescription,
    notificationEndpoint,
    notificationId,
  }).catch(handleSendNotificationError);
};

/**
 * Handle the notification error by mapping it to a custom exception.
 * @param e - The error to be handled
 * @throws {IssuerResponseError} if the Notification Endpoint returns an error
 * @throws {ValidationFailed} if the notification is invalid
 */
const handleSendNotificationError = (e: unknown): never => {
  Logger.log(LogLevel.ERROR, `Error occurred while sending notification: ${e}`);

  if (e instanceof SdkNotificationError) {
    throw new IssuerResponseError({
      code: IssuerResponseErrorCodes.NotificationFailed,
      message: "Unable to send the notification to the Credential Issuer",
      reason: e.reason,
      statusCode: e.statusCode,
    });
  }

  if (e instanceof SdkValidationError) {
    throw new ValidationFailed({
      message: "Invalid notification",
      reason: e.message,
    });
  }

  throw e;
};
