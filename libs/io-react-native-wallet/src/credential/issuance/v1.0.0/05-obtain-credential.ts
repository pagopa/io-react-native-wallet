import { JWT } from "@pagopa/expo-jwt";
import { v4 as uuidv4 } from "uuid";

import type { IssuanceApi } from "../api";

import { assertLocalSigners, type Signer } from "../../../utils/crypto";
import { createDPopToken } from "../../../utils/dpop";
import {
  IoWalletError,
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ResponseErrorBuilder,
  UnexpectedStatusCodeError,
  UnimplementedFeatureError,
  ValidationFailed,
} from "../../../utils/errors";
import { sha256ToBase64Url } from "../../../utils/hash";
import { Logger, LogLevel } from "../../../utils/logging";
import { hasStatusOrThrow } from "../../../utils/misc";
import { CredentialResponse, NonceResponse } from "./types";

export const createNonceProof = async (
  nonce: string,
  issuer: string,
  audience: string,
  signer: Signer,
): Promise<string> =>
  new JWT(signer)
    .setProtectedHeader({
      jwk: await signer.getPublicKey(),
      typ: "openid4vci-proof+jwt",
    })
    .setPayload({
      aud: audience,
      iss: issuer,
      nonce,
    })
    .setIssuedAt()
    .setExpirationTime("5min")
    .sign();

export const obtainCredential: IssuanceApi["obtainCredential"] = async (
  issuerConf,
  accessToken,
  clientId,
  credentialDefinition,
  context,
) => {
  const { appFetch = fetch, credentialSigner, dPopSigner } = context;
  assertLocalSigners("1.0.0", credentialSigner, dPopSigner);
  const { credential_configuration_id, credential_identifier } =
    credentialDefinition;

  const credentialUrl = issuerConf.credential_endpoint;
  const issuerUrl = issuerConf.credential_issuer;
  const nonceUrl = issuerConf.nonce_endpoint;

  // Fetch the nonce from the Credential Issuer
  const { c_nonce } = await appFetch(nonceUrl, {
    headers: { "Content-Type": "application/json" },
    method: "POST",
  })
    .then(hasStatusOrThrow(200))
    .then((res) => res.json())
    .then((body) => NonceResponse.parse(body));

  /**
   * JWT proof token to bind the request nonce to the key that will bind the holder User with the Credential
   * This is presented along with the access token to the Credential Endpoint as proof of possession of the private key used to sign the Access Token.
   * @see https://openid.net/specs/openid-4-verifiable-credential-issuance-1_0.html#name-proof-types
   */
  const signedNonceProof = await createNonceProof(
    c_nonce,
    clientId,
    issuerUrl,
    credentialSigner,
  );

  Logger.log(LogLevel.DEBUG, `Signed nonce proof: ${signedNonceProof}`);

  // Validation of accessTokenResponse.authorization_details if contain credentialDefinition
  const containsCredentialDefinition = accessToken.authorization_details.some(
    (c) =>
      c.credential_configuration_id === credential_configuration_id &&
      (credential_identifier
        ? c.credential_identifiers.includes(credential_identifier)
        : true),
  );

  if (!containsCredentialDefinition) {
    Logger.log(
      LogLevel.ERROR,
      `Credential definition not found in the access token response ${accessToken.authorization_details}`,
    );
    throw new ValidationFailed({
      message:
        "The access token response does not contain the requested credential",
    });
  }

  /**
   * The credential request body.
   * We accept both `credential_identifier` (recommended) and `credential_configuration_id`
   * when the Authorization Server does not support `credential_identifier`.
   * @see https://openid.net/specs/openid-4-verifiable-credential-issuance-1_0-15.html#section-3.3.4
   */
  const credentialRequestFormBody = credential_identifier
    ? {
        credential_identifier: credential_identifier,
        proof: { jwt: signedNonceProof, proof_type: "jwt" },
      }
    : {
        credential_configuration_id: credential_configuration_id,
        proof: { jwt: signedNonceProof, proof_type: "jwt" },
      };

  Logger.log(
    LogLevel.DEBUG,
    `Credential request body: ${JSON.stringify(credentialRequestFormBody)}`,
  );

  const tokenRequestSignedDPop = await createDPopToken(
    {
      ath: sha256ToBase64Url(accessToken.access_token),
      htm: "POST",
      htu: credentialUrl,
      jti: `${uuidv4()}`,
    },
    dPopSigner,
  );

  Logger.log(LogLevel.DEBUG, `Token request DPoP: ${tokenRequestSignedDPop}`);

  const credentialRes = await appFetch(credentialUrl, {
    body: JSON.stringify(credentialRequestFormBody),
    headers: {
      Authorization: `${accessToken.token_type} ${accessToken.access_token}`,
      "Content-Type": "application/json",
      DPoP: tokenRequestSignedDPop,
    },
    method: "POST",
  })
    .then(hasStatusOrThrow(200))
    .then((res) => res.json())
    .then((body) => CredentialResponse.safeParse(body))
    .catch(handleObtainCredentialError);

  if (!credentialRes.success) {
    Logger.log(
      LogLevel.ERROR,
      `Credential Response validation failed: ${credentialRes.error.message}`,
    );
    throw new ValidationFailed({
      message: "Credential Response validation failed",
      reason: credentialRes.error.message,
    });
  }

  Logger.log(
    LogLevel.DEBUG,
    `Credential Response: ${JSON.stringify(credentialRes.data)}`,
  );

  // Extract the format corresponding to the credential_configuration_id used
  const issuerCredentialConfig =
    issuerConf.credential_configurations_supported[credential_configuration_id];

  const credential = credentialRes.data.credentials[0]?.credential;
  if (!credential) {
    throw new IoWalletError(
      `No credential found in the response for credential_configuration_id ${credential_configuration_id}`,
    );
  }

  const format = issuerCredentialConfig?.format;
  if (!format) {
    throw new IoWalletError(
      `No format found for credential_configuration_id ${credential_configuration_id} in the issuer configuration`,
    );
  }

  // TODO: [SIW-2264] Handle multiple credentials
  return {
    credentials: [{ credential, format }],
    type: "immediate",
  };
};

/**
 * Handle the credential error by mapping it to a custom exception.
 * If the error is not an instance of {@link UnexpectedStatusCodeError}, it is thrown as is.
 * @param e - The error to be handled
 * @throws {IssuerResponseError} with a specific code for more context
 */
const handleObtainCredentialError = (e: unknown) => {
  Logger.log(LogLevel.ERROR, `Error occurred while obtaining credential: ${e}`);

  if (!(e instanceof UnexpectedStatusCodeError)) {
    throw e;
  }

  throw new ResponseErrorBuilder(IssuerResponseError)
    .handle(201, {
      // Although it is technically not an error, we handle it as such to avoid
      // changing the return type of `obtainCredential` and introduce a breaking change.
      code: IssuerResponseErrorCodes.CredentialIssuingNotSynchronous,
      message:
        "This credential cannot be issued synchronously. It will be available at a later time.",
    })
    .handle(403, {
      code: IssuerResponseErrorCodes.CredentialInvalidStatus,
      message: "Invalid status found for the given credential",
    })
    .handle(404, {
      code: IssuerResponseErrorCodes.CredentialInvalidStatus,
      message: "Invalid status found for the given credential",
    })
    .handle("*", {
      code: IssuerResponseErrorCodes.CredentialRequestFailed,
      message: "Unable to obtain the requested credential",
    })
    .buildFrom(e);
};

export const obtainCredentialsBatch: IssuanceApi["obtainCredentialsBatch"] =
  () => {
    throw new UnimplementedFeatureError("obtainCredentialsBatch", "1.0.0");
  };

export const obtainDeferredCredential: IssuanceApi["obtainDeferredCredential"] =
  () => {
    throw new UnimplementedFeatureError("obtainDeferredCredential", "1.0.0");
  };
