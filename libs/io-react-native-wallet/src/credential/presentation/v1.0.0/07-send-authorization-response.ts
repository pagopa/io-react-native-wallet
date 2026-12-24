import { EncryptJwe } from "@pagopa/expo-jwt";

import type { JWK } from "../../../utils/jwk";
import type { RelyingPartyConfig, RemotePresentationApi } from "../api";
import type { RequestObject } from "../api/types";

import { prepareVpToken } from "../../../sd-jwt";
import {
  IoWalletError,
  RelyingPartyResponseError,
  RelyingPartyResponseErrorCodes,
  ResponseErrorBuilder,
  UnexpectedStatusCodeError,
} from "../../../utils/errors";
import { isEncryptionKey } from "../../../utils/jwk";
import { hasStatusOrThrow } from "../../../utils/misc";
import { NoSuitableKeysFoundInEntityConfiguration } from "../common/errors";
import { buildDirectPostBody } from "../common/utils/http";
import { AuthorizationResponse, DirectAuthorizationBodyPayload } from "./types";
import { getJwksFromRpConfig } from "./utils.jwks";

const defaultEncryptionAlg = (key: JWK) =>
  key.kty === "EC" ? "ECDH-ES" : "RSA-OAEP-256";

/**
 * Selects a public key (with `use = enc`) from the set of JWK keys
 * offered by the Relying Party (RP) for encryption.
 *
 * @param rpJwkKeys - The array of JWKs retrieved from the RP entity configuration.
 * @param alg - The encryption algorithm requested by the RP, if specified.
 * @returns The first suitable public key found in the list.
 * @throws {NoSuitableKeysFoundInEntityConfiguration} If no suitable encryption key is found.
 */
export const choosePublicKeyToEncrypt = (
  rpJwkKeys: JWK[],
  alg?: string,
): JWK => {
  const encKey = rpJwkKeys.find(
    (jwk) =>
      jwk.use === "enc" &&
      isEncryptionKey(jwk, alg ?? defaultEncryptionAlg(jwk)),
  );

  if (encKey) {
    return encKey;
  }

  // No suitable key found
  throw new NoSuitableKeysFoundInEntityConfiguration(
    "No suitable public key found for encryption.",
  );
};

/**
 * Builds a URL-encoded form body for a direct POST response using JWT encryption.
 *
 * @param jwkKeys - Array of JWKs from the Relying Party for encryption.
 * @param requestObject - Contains state, nonce, and other relevant info.
 * @param payload - Object that contains the VP token to encrypt and the mapping of the credential disclosures
 * @returns A URL-encoded string for an `application/x-www-form-urlencoded` POST body, where `response` contains the encrypted JWE.
 */
export const buildDirectPostJwtBody = async (
  requestObject: RequestObject,
  rpConf: RelyingPartyConfig,
  payload: DirectAuthorizationBodyPayload,
): Promise<string> => {
  type Jwe = ConstructorParameters<typeof EncryptJwe>[1];

  // Prepare the authorization response payload to be encrypted
  const authzResponsePayload = JSON.stringify({
    state: requestObject.state,
    ...payload,
  });
  // Choose a suitable public key for encryption
  const { keys } = getJwksFromRpConfig(rpConf);
  const encPublicJwk = choosePublicKeyToEncrypt(
    keys,
    rpConf.authorization_encrypted_response_alg,
  );

  // Encrypt the authorization payload
  const {
    authorization_encrypted_response_alg,
    authorization_encrypted_response_enc,
  } = rpConf;

  const encryptedResponse = await new EncryptJwe(authzResponsePayload, {
    alg:
      (authorization_encrypted_response_alg as Jwe["alg"]) ??
      defaultEncryptionAlg(encPublicJwk),
    enc:
      (authorization_encrypted_response_enc as Jwe["enc"]) || "A256CBC-HS512",
    kid: encPublicJwk.kid,
  }).encrypt(encPublicJwk);

  // Build the x-www-form-urlencoded form body
  const formBody = new URLSearchParams({
    response: encryptedResponse,
    ...(requestObject.state && { state: requestObject.state }),
  });
  return formBody.toString();
};

export const prepareRemotePresentations: RemotePresentationApi["prepareRemotePresentations"] =
  async (credentials, requestObject) => {
    const presentations = await Promise.all(
      credentials.map(async (item) => {
        const { vp_token } = await prepareVpToken(
          requestObject.nonce,
          requestObject.client_id,
          [item.credential, item.presentationFrame, item.signer],
        );

        return {
          credentialId: item.id,
          format: item.format,
          requestedClaims: item.requiredDisclosures.map(({ name }) => name),
          vpToken: vp_token,
        };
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
    if (!rpConf) {
      throw new IoWalletError(
        "Relying Party Configuration is required for OpenID Federation clients",
      );
    }

    const { presentations } = remotePresentation;
    // 1. Prepare the VP token as a JSON object with keys corresponding to the DCQL query credential IDs
    const requestBody = await buildDirectPostJwtBody(requestObject, rpConf, {
      vp_token: presentations.reduce(
        (acc, presentation) => ({
          ...acc,
          [presentation.credentialId]: presentation.vpToken,
        }),
        {} as Record<string, string>,
      ),
    });

    // 2. Send the authorization response via HTTP POST and validate the response
    return await appFetch(requestObject.response_uri, {
      body: requestBody,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      method: "POST",
    })
      .then(hasStatusOrThrow(200))
      .then((res) => res.json())
      .then(AuthorizationResponse.parse)
      .catch(handleAuthorizationResponseError);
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

/**
 * Handle the the presentation error by mapping it to a custom exception.
 * If the error is not an instance of {@link UnexpectedStatusCodeError}, it is thrown as is.
 * @param e - The error to be handled
 * @throws {RelyingPartyResponseError} with a specific code for more context
 */
const handleAuthorizationResponseError = (e: unknown) => {
  if (!(e instanceof UnexpectedStatusCodeError)) {
    throw e;
  }

  throw new ResponseErrorBuilder(RelyingPartyResponseError)
    .handle(400, {
      code: RelyingPartyResponseErrorCodes.InvalidAuthorizationResponse,
      message:
        "The Authorization Response contains invalid parameters or it is malformed",
    })
    .handle(403, {
      code: RelyingPartyResponseErrorCodes.InvalidAuthorizationResponse,
      message: "The Authorization Response was forbidden",
    })
    .handle("*", {
      code: RelyingPartyResponseErrorCodes.RelyingPartyGenericError,
      message: "Unable to successfully send the Authorization Response",
    })
    .buildFrom(e);
};
