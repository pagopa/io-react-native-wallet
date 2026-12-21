import type {
  CredentialIssuance,
  IoWallet,
  Signer,
} from "@pagopa/io-react-native-wallet";

import appFetch from "./fetch";

export interface IssuanceContext {
  accessToken: AccessToken;
  /** Timestamp (ms) of when the Access Token was obtained, used to detect its expiration */
  accessTokenObtainedAt: number;
  credentialConfigurationId: string;
  dPopSigner: Signer;
  issuerConf: CredentialIssuance.IssuerConfig;
  /** Optional callback to track the progress of the issuance, e.g. to show it in the UI */
  onEvent?: (event: IssuanceEvent) => void;
  wallet: IoWallet;
  walletInstanceAttestation: string;
  wiaSigner: Signer;
}

/**
 * Events emitted during the issuance, after the credential request.
 */
export type IssuanceEvent =
  | {
      /** Number of requests made to the Deferred Endpoint, 0 for immediate issuance */
      deferredRequests: number;
      type: "issued";
    }
  | {
      event: CredentialIssuance.NotificationEvent;
      outcome: "failed" | "sent";
      type: "notification";
    }
  | {
      interval: number;
      /** Number of requests made to the Deferred Endpoint so far */
      requests: number;
      transactionId: string;
      type: "deferred";
    }
  | { message: string; type: "failed" }
  | { type: "token_refreshed" };

type AccessToken = Pick<
  CredentialIssuance.TokenResponse,
  "access_token" | "expires_in" | "refresh_token"
>;

type ImmediateResult = Extract<
  CredentialIssuance.ObtainCredentialResult,
  { type: "immediate" }
>;

/**
 * Maximum number of requests to the Deferred Endpoint.
 */
export const MAX_DEFERRED_ATTEMPTS = 5;

/**
 * Maximum interval (in seconds) the example app is willing to wait between two requests.
 * Real wallets should persist the transaction and retry later, possibly in a different session.
 */
const MAX_DEFERRED_INTERVAL = 60;

const sleep = (seconds: number) =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000));

const isAccessTokenExpired = ({
  accessToken,
  accessTokenObtainedAt,
}: IssuanceContext) =>
  accessToken.expires_in !== undefined &&
  Date.now() >= accessTokenObtainedAt + accessToken.expires_in * 1000;

/**
 * Refreshes the Access Token if it is expired and a Refresh Token is available.
 * @returns The updated issuance context
 */
const refreshAccessTokenIfExpired = async (
  ctx: IssuanceContext,
): Promise<IssuanceContext> => {
  if (!isAccessTokenExpired(ctx) || !ctx.accessToken.refresh_token) {
    return ctx;
  }

  const { accessToken } =
    await ctx.wallet.CredentialIssuance.refreshAccessToken(
      ctx.issuerConf,
      ctx.accessToken.refresh_token,
      {
        appFetch,
        dPopSigner: ctx.dPopSigner,
        walletInstanceAttestation: ctx.walletInstanceAttestation,
        wiaSigner: ctx.wiaSigner,
      },
    );

  ctx.onEvent?.({ type: "token_refreshed" });

  return {
    ...ctx,
    accessToken: {
      ...accessToken,
      // The Refresh Token might not be rotated
      refresh_token: accessToken.refresh_token ?? ctx.accessToken.refresh_token,
    },
    accessTokenObtainedAt: Date.now(),
  };
};

/**
 * Simplified implementation of the deferred flow: when the credential issuance is deferred,
 * it polls the Deferred Endpoint within the same session until the credential is issued,
 * refreshing the Access Token when it expires.
 * @param result The result of `obtainCredential` or `obtainCredentialsBatch`
 * @param ctx The issuance context
 * @returns The issued credentials and the updated issuance context
 */
export const resolveDeferredIssuance = async (
  result: CredentialIssuance.ObtainCredentialResult,
  ctx: IssuanceContext,
): Promise<{ ctx: IssuanceContext; result: ImmediateResult }> => {
  try {
    return await pollDeferredEndpoint(result, ctx);
  } catch (error) {
    ctx.onEvent?.({
      message: error instanceof Error ? error.message : String(error),
      type: "failed",
    });
    throw error;
  }
};

const pollDeferredEndpoint = async (
  result: CredentialIssuance.ObtainCredentialResult,
  ctx: IssuanceContext,
): Promise<{ ctx: IssuanceContext; result: ImmediateResult }> => {
  let currentCtx = ctx;
  let currentResult = result;
  let requests = 0;

  while (currentResult.type === "deferred") {
    const { interval, transactionId } = currentResult;
    ctx.onEvent?.({ interval, requests, transactionId, type: "deferred" });
    if (requests >= MAX_DEFERRED_ATTEMPTS || interval > MAX_DEFERRED_INTERVAL) {
      throw new Error(
        `Deferred credential not ready (transaction ${transactionId}, interval ${interval}s): retry later`,
      );
    }

    await sleep(interval);
    currentCtx = await refreshAccessTokenIfExpired(currentCtx);
    currentResult =
      await currentCtx.wallet.CredentialIssuance.obtainDeferredCredential(
        currentCtx.issuerConf,
        currentCtx.accessToken,
        {
          credential_configuration_id: currentCtx.credentialConfigurationId,
          transaction_id: transactionId,
        },
        { appFetch, dPopSigner: currentCtx.dPopSigner },
      );
    requests++;
  }

  ctx.onEvent?.({ deferredRequests: requests, type: "issued" });

  return { ctx: currentCtx, result: currentResult };
};

/**
 * Notifies the Credential Issuer about the outcome of the issuance, when a Notification ID is available.
 * Errors are only logged as the notification must not block the issuance flow.
 */
export const notifyIssuer = async (
  ctx: IssuanceContext,
  notificationId: string | undefined,
  event: CredentialIssuance.NotificationEvent,
) => {
  if (!notificationId) {
    return;
  }
  try {
    await ctx.wallet.CredentialIssuance.sendNotification(
      ctx.issuerConf,
      ctx.accessToken,
      { event, notificationId },
      { appFetch, dPopSigner: ctx.dPopSigner },
    );
    ctx.onEvent?.({ event, outcome: "sent", type: "notification" });
  } catch (error) {
    console.warn("Unable to send the notification to the Issuer", error);
    ctx.onEvent?.({ event, outcome: "failed", type: "notification" });
  }
};
