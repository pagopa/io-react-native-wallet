import {
  type AccessTokenRequest,
  createClientAttestationPopJwt,
  createTokenDPoP,
  fetchTokenResponse,
} from "@pagopa/io-wallet-oauth2";
import { UnexpectedStatusCodeError as SdkUnexpectedStatusCodeError } from "@pagopa/io-wallet-utils";
import { v4 as uuidv4 } from "uuid";

import type { Signer } from "../../../utils/crypto";
import type { IssuanceApi, IssuerConfig, TokenResponse } from "../api";

import {
  createSignJwtFromSigner,
  partialCallbacks,
} from "../../../utils/callbacks";
import { sdkConfigV1_4 } from "../../../utils/config";
import {
  IoWalletError,
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ValidationFailed,
} from "../../../utils/errors";
import { Logger, LogLevel } from "../../../utils/logging";
import { RefreshTokenResponse } from "../api/types";

interface TokenRequestParams {
  accessTokenRequest: AccessTokenRequest;
  appFetch: typeof fetch;
  dPopSigner: Signer;
  issuerConf: IssuerConfig;
  walletInstanceAttestation: string;
  wiaSigner: Signer;
}

/**
 * Sends a request to the Token Endpoint with a fresh DPoP proof and Wallet Attestation PoP.
 */
const requestToken = async ({
  accessTokenRequest,
  appFetch,
  dPopSigner,
  issuerConf,
  walletInstanceAttestation,
  wiaSigner,
}: TokenRequestParams) => {
  const tokenDPoP = await createTokenDPoP({
    callbacks: {
      ...partialCallbacks,
      signJwt: createSignJwtFromSigner(dPopSigner),
    },
    jti: uuidv4(),
    signer: {
      alg: "ES256",
      method: "jwk",
      publicJwk: await dPopSigner.getPublicKey(),
    },
    tokenRequest: {
      method: "POST",
      url: issuerConf.token_endpoint,
    },
  });

  const clientAttestationDPoP = await createClientAttestationPopJwt({
    authorizationServer: issuerConf.credential_issuer,
    callbacks: {
      generateRandom: partialCallbacks.generateRandom,
      signJwt: createSignJwtFromSigner(wiaSigner),
    },
    clientAttestation: walletInstanceAttestation,
    config: sdkConfigV1_4,
    signer: {
      alg: "ES256",
      method: "jwk",
      publicJwk: await wiaSigner.getPublicKey(),
    },
  });

  return fetchTokenResponse({
    accessTokenEndpoint: issuerConf.token_endpoint,
    accessTokenRequest,
    callbacks: {
      ...partialCallbacks,
      fetch: appFetch,
    },
    clientAttestationDPoP,
    dPoP: tokenDPoP.jwt,
    walletAttestation: walletInstanceAttestation,
  });
};

export const authorizeAccess: IssuanceApi["authorizeAccess"] = async (
  issuerConf,
  code,
  redirectUri,
  codeVerifier,
  context,
) => {
  const {
    appFetch = fetch,
    dPopSigner,
    walletInstanceAttestation,
    wiaSigner,
  } = context;

  const tokenResponse = await requestToken({
    accessTokenRequest: {
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    },
    appFetch,
    dPopSigner,
    issuerConf,
    walletInstanceAttestation,
    wiaSigner,
  });

  // `authorization_details` might be undefined if the PAR used `scope`.
  // We currently do not support `scope` only.
  if (!tokenResponse.authorization_details) {
    throw new IoWalletError(
      "Access token without authorization_details is not supported",
    );
  }

  return {
    accessToken: tokenResponse as TokenResponse,
  };
};

export const refreshAccessToken: IssuanceApi["refreshAccessToken"] = async (
  issuerConf,
  refreshToken,
  context,
) => {
  const {
    appFetch = fetch,
    dPopSigner,
    walletInstanceAttestation,
    wiaSigner,
  } = context;

  const tokenResponse = await requestToken({
    accessTokenRequest: {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    },
    appFetch,
    dPopSigner,
    issuerConf,
    walletInstanceAttestation,
    wiaSigner,
  }).catch(handleRefreshAccessTokenError);

  const result = RefreshTokenResponse.safeParse(tokenResponse);

  if (!result.success) {
    throw new ValidationFailed({
      message: "Refresh Token Response validation failed",
      reason: result.error.message,
    });
  }

  return { accessToken: result.data };
};

/**
 * Handle the refresh token error by mapping it to a custom exception.
 * If the error is not an instance of {@link SdkUnexpectedStatusCodeError}, it is thrown as is.
 * @param e - The error to be handled
 * @throws {IssuerResponseError} with a specific code for more context
 */
const handleRefreshAccessTokenError = (e: unknown): never => {
  Logger.log(LogLevel.ERROR, `Error occurred while refreshing token: ${e}`);

  if (!(e instanceof SdkUnexpectedStatusCodeError)) {
    throw e;
  }

  throw new IssuerResponseError({
    code: IssuerResponseErrorCodes.RefreshTokenFailed,
    message: "Unable to refresh the Access Token",
    reason: e.reason,
    statusCode: e.statusCode,
  });
};
