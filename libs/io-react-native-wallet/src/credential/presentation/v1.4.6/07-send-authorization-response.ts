import { thumbprint } from "@pagopa/expo-jwt";
import {
  extractEncryptionJwkFromJwks,
  createAuthorizationResponse as sdkCreateAuthorizationResponse,
  fetchAuthorizationResponse as sdkFetchAuthorizationResponse,
} from "@pagopa/io-wallet-oid4vp";
import { b64utob64 } from "jsrsasign";

import type { RelyingPartyConfig, RemotePresentationApi } from "../api";
import type { RequestObject } from "../api/types";

import { prepareVpToken } from "../../../sd-jwt";
import { base64ToBase64Url } from "../../../utils/base64";
import { partialCallbacks } from "../../../utils/callbacks";
import { sdkConfigV1_4 } from "../../../utils/config";
import {
  IoWalletError,
  RelyingPartyResponseError,
} from "../../../utils/errors";
import { isEncryptionKey } from "../../../utils/jwk";
import { hasStatusOrThrow } from "../../../utils/misc";
import { buildDirectPostBody } from "../common/utils/http";
import { mapSdkAuthorizationResponseError } from "./sdkErrorMapper";
import { AuthorizationResponse } from "./types";

// JWE alg used to encrypt the authorization response
const RESPONSE_ENCRYPTION_ALG = "ECDH-ES";

/**
 * Resolves the JWKS used to encrypt the authorization response.
 * The SDK gives priority to the Request Object's client_metadata, then falls back to the RP configuration
 * (when the RP is not an OpenID Federation client, rpConf is undefined).
 */
const getResponseEncryptionJwks = (
  requestObject: RequestObject,
  rpConf?: RelyingPartyConfig,
) => {
  const jwks = requestObject.client_metadata?.jwks ?? rpConf?.jwks;
  if (!jwks) {
    throw new IoWalletError(
      "Missing jwks in both rpConf and requestObject.client_metadata",
    );
  }
  return jwks;
};

/**
 * Computes the base64url SHA-256 thumbprint (RFC 7638) of the key the SDK will use to encrypt the
 * authorization response. It binds the ISO 18013-7 mdoc DeviceResponse to the encrypted response
 * through the OpenID4VP session transcript.
 */
const getResponseEncryptionJwkThumbprint = async (
  requestObject: RequestObject,
  rpConf?: RelyingPartyConfig,
) => {
  const encryptionJwk = extractEncryptionJwkFromJwks(
    getResponseEncryptionJwks(requestObject, rpConf),
    { supportedAlgValues: [RESPONSE_ENCRYPTION_ALG] },
  );
  if (
    !encryptionJwk ||
    !isEncryptionKey(encryptionJwk, RESPONSE_ENCRYPTION_ALG)
  ) {
    throw new IoWalletError("No encryption JWK found in metadata");
  }
  return thumbprint(encryptionJwk);
};

/**
 * Prepares remote presentations for a set of credentials.
 *
 * For each credential, this function:
 * - Validates the credential format (currently supports 'mso_mdoc' or 'dc+sd-jwt').
 * - Generates a verifiable presentation token (vpToken) using the appropriate method.
 * - For ISO 18013-7, binds the DeviceResponse to the thumbprint of the response encryption key.
 *
 * @param credentials - An array of credential items containing format, credential data, requested claims, and key information.
 * @param requestObject - The Request Object of the presentation.
 * @param rpConf - Optional Relying Party configuration (OpenID Federation clients only).
 * @param context.mdocDeviceResponseGenerator - Consumer-provided callback that generates and signs the mdoc DeviceResponse. Required for mdoc credentials.
 * @returns A promise that resolves to an object containing an array of presentations.
 * @throws {CredentialNotFoundError} When the credential format is unsupported.
 */
export const prepareRemotePresentations: RemotePresentationApi["prepareRemotePresentations"] =
  async (credentials, requestObject, rpConf, context = {}) => {
    const presentations = await Promise.all(
      credentials.map(async (item) => {
        const { format } = item;

        if (format === "dc+sd-jwt") {
          const { vp_token } = await prepareVpToken(
            requestObject.nonce,
            requestObject.client_id,
            [item.credential, item.presentationFrame, item.signer],
          );

          return {
            credentialId: item.id,
            format,
            requestedClaims: item.requiredDisclosures.map(({ name }) => name),
            vpToken: vp_token,
          };
        }

        if (format === "mso_mdoc") {
          if (!context.mdocDeviceResponseGenerator) {
            throw new IoWalletError("Missing mdocDeviceResponseGenerator");
          }

          const deviceResponse = await context.mdocDeviceResponseGenerator({
            clientId: requestObject.client_id,
            docType: item.doctype,
            issuerSignedContent: b64utob64(item.credential),
            jwkThumbprint: await getResponseEncryptionJwkThumbprint(
              requestObject,
              rpConf,
            ),
            presentationFrame: item.presentationFrame,
            requestNonce: requestObject.nonce,
            responseUri: requestObject.response_uri,
            signer: item.signer,
          });

          return {
            credentialId: item.id,
            format: "mso_mdoc",
            requestedClaims: item.requiredDisclosures.map(({ name }) => name),
            vpToken: base64ToBase64Url(deviceResponse),
          };
        }

        throw new IoWalletError(`${format} format is not supported.`);
      }),
    );

    return { presentations };
  };

export const sendAuthorizationResponse: RemotePresentationApi["sendAuthorizationResponse"] =
  async (
    requestObject,
    remotePresentation,
    rpConf,
    { appFetch = fetch } = {},
  ) => {
    try {
      const clientMetadata = requestObject.client_metadata;
      const rpJwks = {
        encrypted_response_enc_values_supported:
          rpConf?.encrypted_response_enc_values_supported ??
          clientMetadata?.encrypted_response_enc_values_supported,
        jwks: getResponseEncryptionJwks(requestObject, rpConf),
      };

      const vp_token = remotePresentation.presentations.reduce(
        (acc, p) => {
          (acc[p.credentialId] ??= []).push(p.vpToken);
          return acc;
        },
        {} as Record<string, string[]>,
      );

      const { jarm } = await sdkCreateAuthorizationResponse({
        // Must match the alg used to compute the mdoc jwkThumbprint in prepareRemotePresentations
        authorization_encrypted_response_alg: RESPONSE_ENCRYPTION_ALG,
        callbacks: {
          encryptJwe: partialCallbacks.encryptJwe,
          generateRandom: partialCallbacks.generateRandom,
        },
        config: sdkConfigV1_4,
        requestObject,
        rpJwks,
        vp_token,
      });

      return await sdkFetchAuthorizationResponse({
        authorizationResponseJarm: jarm.responseJwe,
        callbacks: { fetch: appFetch },
        presentationResponseUri: requestObject.response_uri,
      });
    } catch (err) {
      throw mapSdkAuthorizationResponseError(err);
    }
  };

export const sendAuthorizationErrorResponse: RemotePresentationApi["sendAuthorizationErrorResponse"] =
  async (
    requestObject,
    { error, errorDescription },
    { appFetch = fetch } = {},
  ) => {
    const requestBody = await buildDirectPostBody(requestObject, {
      error,
      error_description: errorDescription,
    });

    return await appFetch(requestObject.response_uri, {
      body: requestBody,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      method: "POST",
    })
      .then(hasStatusOrThrow(200, RelyingPartyResponseError))
      .then((res) => res.json())
      .then(AuthorizationResponse.parse);
  };
