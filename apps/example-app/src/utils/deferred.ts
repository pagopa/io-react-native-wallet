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
  wallet: IoWallet;
  walletInstanceAttestation: string;
  wiaSigner: Signer;
}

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
const MAX_DEFERRED_ATTEMPTS = 5;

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
  let currentCtx = ctx;
  let currentResult = result;

  for (let attempt = 1; currentResult.type === "deferred"; attempt++) {
    const { interval, transactionId } = currentResult;
    if (attempt > MAX_DEFERRED_ATTEMPTS || interval > MAX_DEFERRED_INTERVAL) {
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
  }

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
  } catch (error) {
    console.warn("Unable to send the notification to the Issuer", error);
  }
};
