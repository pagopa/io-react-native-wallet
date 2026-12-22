import { createTokenDPoP } from "@pagopa/io-wallet-oauth2";
import {
  createCredentialRequest,
  type CredentialResponse,
  fetchCredentialResponse,
  fetchDeferredCredentialResponse,
  DeferredCredentialError as SdkDeferredCredentialError,
} from "@pagopa/io-wallet-oid4vci";
import {
  type CallbackContext,
  type JwtSignerJwk,
  UnexpectedStatusCodeError as SdkUnexpectedStatusCodeError,
  ValidationError as SdkValidationError,
} from "@pagopa/io-wallet-utils";
import { v4 as uuidv4 } from "uuid";

import type { Signer } from "../../../utils/crypto";
import type {
  CredentialFormat,
  IssuanceApi,
  IssuerConfig,
  ObtainCredentialResult,
} from "../api";
import type { AuthorizeAccessApi } from "../api/04-authorize-access";

import {
  createSignJwtFromSigner,
  partialCallbacks,
} from "../../../utils/callbacks";
import { sdkConfigV1_4 } from "../../../utils/config";
import {
  IoWalletError,
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ResponseErrorBuilder,
  ValidationFailed,
} from "../../../utils/errors";
import { Logger, LogLevel } from "../../../utils/logging";
import { hasStatusOrThrow, type Out } from "../../../utils/misc";
import { NonceResponse } from "./types";

interface CreateRequestParams {
  accessToken: Out<AuthorizeAccessApi["authorizeAccess"]>["accessToken"];
  appFetch?: typeof fetch;
  clientId: string;
  credentialIdentifier: string;
  credentialSigners: Signer[];
  dPopSigner: Signer;
  issuerConf: IssuerConfig;
  keyAttestationJwt: string;
}

/**
 * Creates a DPoP proof bound to the Access Token (`ath` claim) for a POST request
 * to a protected endpoint of the Credential Issuer.
 */
export const createAccessTokenDPoP = async (
  dPopSigner: Signer,
  accessToken: string,
  url: string,
) => {
  const { jwt } = await createTokenDPoP({
    accessToken,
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
    tokenRequest: { method: "POST", url },
  });
  return jwt;
};

/**
 * Maps the SDK Credential Response, which can be immediate or deferred, to {@link ObtainCredentialResult}.
 */
const mapCredentialResponse = (
  credentialRes: CredentialResponse,
  format: CredentialFormat,
): ObtainCredentialResult => {
  if ("transaction_id" in credentialRes) {
    if (!("interval" in credentialRes)) {
      throw new ValidationFailed({
        message: "The deferred Credential Response does not contain interval",
      });
    }
    return {
      interval: credentialRes.interval,
      transactionId: credentialRes.transaction_id,
      type: "deferred",
    };
  }
  return {
    credentials: credentialRes.credentials.map(({ credential }) => ({
      credential,
      format,
    })),
    notificationId: credentialRes.notification_id,
    type: "immediate",
  };
};

/**
 * Helper to create a credential request and fetch it from the issuer.
 *
 * When multiple keys are provided as {@link Signer}, a batch is requested.
 *
 * @returns The raw credential response
 */
export const requestCredentials = async ({
  accessToken,
  appFetch = fetch,
  clientId,
  credentialIdentifier,
  credentialSigners,
  dPopSigner,
  issuerConf,
  keyAttestationJwt,
}: CreateRequestParams) => {
  const { c_nonce } = await appFetch(issuerConf.nonce_endpoint, {
    headers: { "Content-Type": "application/json" },
    method: "POST",
  })
    .then(hasStatusOrThrow(200))
    .then((res) => res.json())
    .then(NonceResponse.parse);

  const keys = await Promise.all(
    credentialSigners.map(async (signer) => {
      const publicJwk = await signer.getPublicKey();
      return { publicJwk, signer };
    }),
  );

  const signJwt: CallbackContext["signJwt"] = async (jwtSigner, jwt) => {
    if (jwtSigner.method !== "jwk") {
      throw new IoWalletError(`Unsupported signer method: ${jwtSigner.method}`);
    }

    const { signer } =
      keys.find(({ publicJwk }) => publicJwk.kid === jwtSigner.publicJwk.kid) ??
      {};

    if (!signer) {
      throw new IoWalletError(
        `Could not find Signer for key ${jwtSigner.publicJwk.kid}`,
      );
    }

    return createSignJwtFromSigner(signer)(jwtSigner, jwt);
  };

  const signers = keys.map<JwtSignerJwk>(({ publicJwk }) => ({
    alg: "ES256",
    method: "jwk",
    publicJwk,
  }));

  const credentialRequest = await createCredentialRequest({
    callbacks: {
      hash: partialCallbacks.hash,
      signJwt,
    },
    clientId,
    config: sdkConfigV1_4,
    credential_identifier: credentialIdentifier,
    issuerIdentifier: issuerConf.credential_endpoint,
    keyAttestation: keyAttestationJwt,
    maxBatchSize: issuerConf.credential_issuance_batch_size,
    nonce: c_nonce,
    signers,
  });

  const credentialDPoP = await createAccessTokenDPoP(
    dPopSigner,
    accessToken.access_token,
    issuerConf.credential_endpoint,
  );

  return await fetchCredentialResponse({
    accessToken: accessToken.access_token,
    callbacks: {
      fetch: appFetch,
    },
    credentialEndpoint: issuerConf.credential_endpoint,
    credentialRequest: credentialRequest,
    dPoP: credentialDPoP,
  }).catch(handleObtainCredentialError);
};

export const obtainCredential: IssuanceApi["obtainCredential"] = async (
  issuerConf,
  accessToken,
  clientId,
  credentialDefinition,
  context,
) => {
  const {
    appFetch = fetch,
    credentialSigner,
    dPopSigner,
    keyAttestation,
  } = context;
  if (!keyAttestation) {
    throw new ValidationFailed({
      message: "The Key Attestation is required to obtain the credential",
    });
  }

  const { credential_configuration_id, credential_identifier } =
    credentialDefinition;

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

  const credentialRes = await requestCredentials({
    accessToken,
    appFetch,
    clientId,
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- value validated as defined above
    credentialIdentifier: credential_identifier!,
    credentialSigners: [credentialSigner],
    dPopSigner,
    issuerConf,
    keyAttestationJwt: keyAttestation,
  });

  Logger.log(
    LogLevel.DEBUG,
    `Credential Response: ${JSON.stringify(credentialRes)}`,
  );

  // Extract the format corresponding to the credential_configuration_id used
  const issuerCredentialConfig =
    issuerConf.credential_configurations_supported[credential_configuration_id];

  const result = mapCredentialResponse(
    credentialRes,
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- value validated as defined above
    issuerCredentialConfig!.format,
  );

  // TODO: [SIW-2264] Handle multiple credentials
  return result.type === "immediate"
    ? { ...result, credentials: result.credentials.slice(0, 1) }
    : result;
};

export const obtainCredentialsBatch: IssuanceApi["obtainCredentialsBatch"] =
  async (issuerConf, accessToken, clientId, credentialDefinition, context) => {
    const {
      appFetch = fetch,
      credentialSigners,
      dPopSigner,
      keyAttestation,
    } = context;
    if (!keyAttestation) {
      throw new ValidationFailed({
        message: "The Key Attestation is required to obtain the credential",
      });
    }

    const { credential_configuration_id, credential_identifier } =
      credentialDefinition;

    const credentialRes = await requestCredentials({
      accessToken,
      appFetch,
      clientId,
      credentialIdentifier: credential_identifier,
      credentialSigners,
      dPopSigner,
      issuerConf,
      keyAttestationJwt: keyAttestation,
    });

    // Extract the format corresponding to the credential_configuration_id used
    const issuerCredentialConfig =
      issuerConf.credential_configurations_supported[
        credential_configuration_id
      ];

    const result = mapCredentialResponse(
      credentialRes,
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- value validated as defined above
      issuerCredentialConfig!.format,
    );

    if (
      result.type === "immediate" &&
      result.credentials.length !== credentialSigners.length
    ) {
      throw new IoWalletError(
        `Batch size mismatch: expected ${credentialSigners.length} credentials, but got ${result.credentials.length}`,
      );
    }

    return result;
  };

export const obtainDeferredCredential: IssuanceApi["obtainDeferredCredential"] =
  async (issuerConf, accessToken, deferredCredential, context) => {
    const { appFetch = fetch, dPopSigner } = context;
    const { credential_configuration_id, transaction_id } = deferredCredential;
    const deferredCredentialEndpoint = issuerConf.deferred_credential_endpoint;

    if (!deferredCredentialEndpoint) {
      throw new ValidationFailed({
        message: "The Credential Issuer does not support the Deferred Endpoint",
      });
    }

    const issuerCredentialConfig =
      issuerConf.credential_configurations_supported[
        credential_configuration_id
      ];

    if (!issuerCredentialConfig) {
      throw new ValidationFailed({
        message: `Credential configuration ${credential_configuration_id} not supported by the Credential Issuer`,
      });
    }

    const dPoP = await createAccessTokenDPoP(
      dPopSigner,
      accessToken.access_token,
      deferredCredentialEndpoint,
    );

    const credentialRes = await fetchDeferredCredentialResponse({
      accessToken: accessToken.access_token,
      callbacks: { fetch: appFetch },
      config: sdkConfigV1_4,
      deferredCredentialEndpoint,
      dPoP,
      transactionId: transaction_id,
    }).catch(handleObtainDeferredCredentialError);

    Logger.log(
      LogLevel.DEBUG,
      `Deferred Credential Response: ${JSON.stringify(credentialRes)}`,
    );

    return mapCredentialResponse(credentialRes, issuerCredentialConfig.format);
  };

/**
 * Handle the credential error by mapping it to a custom exception.
 * If the error is not an instance of {@link SdkUnexpectedStatusCodeError}, it is thrown as is.
 * @param e - The error to be handled
 * @throws {IssuerResponseError} with a specific code for more context
 */
const handleObtainCredentialError = (e: unknown): never => {
  Logger.log(LogLevel.ERROR, `Error occurred while obtaining credential: ${e}`);

  if (!(e instanceof SdkUnexpectedStatusCodeError)) {
    throw e;
  }

  throw new ResponseErrorBuilder(IssuerResponseError)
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

/**
 * Handle the deferred credential error by mapping it to a custom exception.
 * @param e - The error to be handled
 * @throws {IssuerResponseError} with a specific code for more context
 * @throws {ValidationFailed} if the response is invalid, e.g. the `transaction_id` does not match the request
 */
const handleObtainDeferredCredentialError = (e: unknown): never => {
  if (
    e instanceof SdkDeferredCredentialError &&
    e.errorCode === "invalid_transaction_id"
  ) {
    Logger.log(LogLevel.ERROR, `Invalid deferred transaction ID: ${e}`);
    throw new IssuerResponseError({
      code: IssuerResponseErrorCodes.InvalidTransactionId,
      message: "The transaction ID is invalid or expired",
      reason: e.reason,
      statusCode: e.statusCode,
    });
  }

  if (e instanceof SdkValidationError) {
    throw new ValidationFailed({
      message: "Deferred Credential Response validation failed",
      reason: e.message,
    });
  }

  return handleObtainCredentialError(e);
};
