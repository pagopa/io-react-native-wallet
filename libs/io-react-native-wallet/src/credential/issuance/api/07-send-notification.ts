import type { Signer } from "../../../utils/crypto";
import type { IssuerConfig } from "./IssuerConfig";
import type { NotificationEvent, TokenResponse } from "./types";

export interface SendNotificationApi {
  /**
   * Notifies the Credential Issuer about the outcome of the issuance through the Notification Endpoint.
   * The `notificationId` is returned by {@link obtainCredential}, {@link obtainCredentialsBatch} or {@link obtainDeferredCredential}
   * together with the credentials. In batch issuance, a single notification covers all the issued credentials.
   * @since 5.0.0
   *
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param accessToken The Access Token returned by {@link authorizeAccess} or {@link refreshAccessToken}
   * @param notification.notificationId The notification ID returned with the credentials
   * @param notification.event The event to notify
   * @param notification.eventDescription (optional) Human-readable ASCII description of the event. It should not disclose User behavior or device status
   * @param context.dPopSigner The DPoP signer. It must be the same signer used to obtain the Access Token
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @throws {ValidationFailed} if the Credential Issuer does not have a Notification Endpoint or the notification is invalid
   * @throws {IssuerResponseError} with code {@link IssuerResponseErrorCodes.NotificationFailed} if the Notification Endpoint returns an error
   */
  sendNotification(
    issuerConf: IssuerConfig,
    accessToken: Pick<TokenResponse, "access_token">,
    notification: {
      event: NotificationEvent;
      eventDescription?: string;
      notificationId: string;
    },
    context: {
      appFetch?: typeof fetch;
      dPopSigner: Signer;
    },
  ): Promise<void>;
}
