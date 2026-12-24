import { decode } from "@pagopa/expo-jwt";
import { parseMrtdChallenge } from "@pagopa/io-wallet-oauth2";
import { sendAuthorizationResponseAndExtractCode } from "@pagopa/io-wallet-oid4vci";
import {
  createAuthorizationResponse,
  type CreateAuthorizationResponseResult,
  fetchAuthorizationResponse,
  parseAuthorizeRequest,
} from "@pagopa/io-wallet-oid4vp";
import parseUrl from "parse-url";

import type { JwkSetWithKid, RequestObject } from "../../presentation";
import type { EvaluatedDcqlQuery, IssuanceApi, IssuerConfig } from "../api";

import {
  AuthorizationErrorShape,
  type AuthorizationResult,
  AuthorizationResultShape,
} from "../../../utils/auth";
import {
  createVerifyJwtFromJwks,
  partialCallbacks,
} from "../../../utils/callbacks";
import { sdkConfigV1_5 } from "../../../utils/config";
import { IoWalletError, IssuerResponseError } from "../../../utils/errors";
import { Logger, LogLevel } from "../../../utils/logging";
import { hasStatusOrThrow } from "../../../utils/misc";
import { RemotePresentation as RemotePresentationFlow } from "../../presentation/v1.5.0";
import { evaluateVerifierTrust } from "../../presentation/v1.5.0/04-evaluate-verifier-trust";
import { verifyRequestObject } from "../../presentation/v1.5.0/05-verify-request-object";
import {
  getEudiClientMetadata,
  getResponseCertificate,
} from "../../presentation/v1.5.0/07-send-authorization-response";
import { AuthorizationError, AuthorizationIdpError } from "../common/errors";
import { mapToRequestObject } from "./mappers";

export const continueUserAuthorizationWithMRTDPoPChallenge: IssuanceApi["continueUserAuthorizationWithMRTDPoPChallenge"] =
  async (authRedirectUrl) => {
    Logger.log(
      LogLevel.DEBUG,
      "The requested credential is a PID and requires MRTD PoP, starting MRTD PoP validation from auth redirect",
    );
    try {
      const parsedChallenge = parseMrtdChallenge({
        redirectUrl: authRedirectUrl,
      });
      return { challenge_info: parsedChallenge.challengeJwt };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "MRTD challenge parsing failed";
      Logger.log(
        LogLevel.ERROR,
        `Error while parsing the authorization response: ${errorMessage}`,
      );
      throw new AuthorizationError(errorMessage);
    }
  };

export const buildAuthorizationUrl: IssuanceApi["buildAuthorizationUrl"] =
  async (issuerRequestUri, clientId, issuerConf, idpHint) => {
    const authzRequestEndpoint = issuerConf.authorization_endpoint;

    const params = new URLSearchParams({
      client_id: clientId,
      request_uri: issuerRequestUri,
    });

    if (idpHint) {
      params.append("idphint", idpHint);
    }

    const authUrl = `${authzRequestEndpoint}?${params}`;

    return { authUrl };
  };

export const completePidUserAuthorizationWithQueryMode: IssuanceApi["completePidUserAuthorizationWithQueryMode"] =
  async (authRedirectUrl) => {
    Logger.log(
      LogLevel.DEBUG,
      "The requested credential is a PID, completing the user authorization with query mode",
    );
    const query = parseUrl(authRedirectUrl).query;

    return parseAuthorizationResponse(query);
  };

export const getRequestedCredentialToBePresented: IssuanceApi["getRequestedCredentialToBePresented"] =
  async (issuerRequestUri, clientId, issuerConf, appFetch = fetch, lotes) => {
    Logger.log(
      LogLevel.DEBUG,
      "The requested credential is not a PID, requesting the credential to be presented",
    );

    const authzRequestEndpoint = issuerConf.authorization_endpoint;
    const params = new URLSearchParams({
      client_id: clientId,
      request_uri: issuerRequestUri,
    });

    Logger.log(
      LogLevel.DEBUG,
      `Requesting the request object to ${authzRequestEndpoint}?${params.toString()}`,
    );

    const requestObjectJwt = await appFetch(
      `${authzRequestEndpoint}?${params.toString()}`,
      { method: "GET" },
    )
      .then(hasStatusOrThrow(200, IssuerResponseError))
      .then((res) => res.text());

    const verifierId = decode(requestObjectJwt).payload.client_id;
    if (typeof verifierId === "string" && verifierId.startsWith("x509_hash:")) {
      if (!lotes) {
        throw new IoWalletError("LoTEs are required for EUDI PID presentation");
      }
      const { requestObject } = await verifyRequestObject(requestObjectJwt, {
        clientId: verifierId,
      });
      getEudiClientMetadata(requestObject);
      const verifierTrust = await evaluateVerifierTrust(requestObjectJwt, {
        appFetch,
        lotes,
      });
      return { ...requestObject, verifierTrust };
    }
    if (lotes) {
      throw new IoWalletError(
        "EUDI PID presentation requires an x509_hash verifier",
      );
    }

    const parsedAuthRequest = await parseAuthorizeRequest({
      callbacks: {
        verifyJwt: createVerifyJwtFromJwks(issuerConf.keys),
      },
      config: sdkConfigV1_5,
      requestObjectJwt,
    });

    return {
      ...mapToRequestObject(parsedAuthRequest),
      verifierTrust: undefined,
    };
  };

// NOTE: this function is not used in the 1.3 issuance flow. It may be removed in the future.
export const completeUserAuthorizationWithFormPostJwtMode: IssuanceApi["completeUserAuthorizationWithFormPostJwtMode"] =
  async (
    requestObject,
    issuerConfig,
    evaluatedDcqlQuery,
    { appFetch = fetch },
  ) => {
    Logger.log(
      LogLevel.DEBUG,
      "The requested credential is not a PID, completing the user authorization with form_post.jwt mode",
    );

    const authzResponse = await processPidPresentationAndCreateAuthzResponse({
      evaluatedDcqlQuery,
      issuerConfig,
      requestObject,
    });

    Logger.log(LogLevel.DEBUG, `Authz response: ${authzResponse}`);

    const issuerSigKey = issuerConfig.keys.find((key) => key.use === "sig");
    if (!issuerSigKey) {
      const errorMessage = "No signature key found in Issuer Metadata JWKS";
      Logger.log(LogLevel.ERROR, errorMessage);
      throw new IoWalletError(errorMessage);
    }

    return sendAuthorizationResponseAndExtractCode({
      authorizationResponseJarm: authzResponse.jarm.responseJwe,
      callbacks: {
        ...partialCallbacks,
        fetch: appFetch,
      },
      iss: requestObject.iss,
      presentationResponseUri: requestObject.response_uri,
      signer: {
        alg: "ES256",
        method: "jwk",
        publicJwk: issuerSigKey,
      },
      state: requestObject.state ?? "",
      x509Certificate: getResponseCertificate(requestObject),
    });
  };

export const completeEaaUserAuthorizationWithQueryMode: IssuanceApi["completeEaaUserAuthorizationWithQueryMode"] =
  async (
    requestObject,
    issuerConfig,
    evaluatedDcqlQuery,
    clientRedirectUri,
    { appFetch = fetch, fetchFinalRedirectUri } = {},
  ) => {
    Logger.log(
      LogLevel.DEBUG,
      "The requested credential is not a PID, completing the user authorization with query mode",
    );

    const authzResponse = await processPidPresentationAndCreateAuthzResponse({
      evaluatedDcqlQuery,
      issuerConfig,
      requestObject,
    });

    Logger.log(
      LogLevel.DEBUG,
      `Authz response: ${JSON.stringify(authzResponse)}`,
    );

    const { redirect_uri } = await fetchAuthorizationResponse({
      authorizationResponseJarm: authzResponse.jarm.responseJwe,
      callbacks: {
        ...partialCallbacks,
        fetch: appFetch,
      },
      presentationResponseUri: requestObject.response_uri,
      x509Certificate: getResponseCertificate(requestObject),
    });

    if (!redirect_uri) {
      const errorMessage =
        "The authorization server did not return a redirect_uri to continue the authorization flow";
      Logger.log(LogLevel.ERROR, errorMessage);
      throw new AuthorizationError(errorMessage);
    }

    let finalRedirectUri: string | undefined;

    if (fetchFinalRedirectUri) {
      finalRedirectUri = await fetchFinalRedirectUri(redirect_uri);
    } else {
      const response = await appFetch(redirect_uri).catch(() => null);
      if (!response || !response.ok) {
        const errorMessage = `An error occurred while completing the authorization flow. Ensure ${clientRedirectUri} is a valid HTTP url for redirect`;
        Logger.log(LogLevel.ERROR, errorMessage);
        throw new AuthorizationError(errorMessage);
      }
      finalRedirectUri = response.url;
    }

    const callback = clientRedirectUri.includes("?")
      ? `${clientRedirectUri}&`
      : `${clientRedirectUri}?`;
    if (!finalRedirectUri?.startsWith(callback)) {
      const errorMessage = `The authorization server did not redirect to the provided client redirect URI. Expected: ${clientRedirectUri}, got: ${finalRedirectUri}`;
      Logger.log(LogLevel.ERROR, errorMessage);
      throw new AuthorizationError(errorMessage);
    }

    return parseAuthorizationResponse(parseUrl(finalRedirectUri).query);
  };

/**
 * Parse the authorization response and return the result which contains code, state and iss.
 * @throws {AuthorizationError} if an error occurs during the parsing process
 * @throws {AuthorizationIdpError} if an error occurs during the parsing process and the error is related to the IDP
 * @param authRes the authorization response to be parsed
 * @returns the authorization result which contains code, state and iss
 */
export const parseAuthorizationResponse = (
  authRes: unknown,
): AuthorizationResult => {
  const authResParsed = AuthorizationResultShape.safeParse(authRes);
  if (!authResParsed.success) {
    const authErr = AuthorizationErrorShape.safeParse(authRes);
    if (!authErr.success) {
      Logger.log(
        LogLevel.ERROR,
        `Error while parsing the authorization response: ${authResParsed.error.message}`,
      );
      throw new AuthorizationError(authResParsed.error.message); // an error occured while parsing the result and the error
    }
    Logger.log(
      LogLevel.ERROR,
      `Error while authorizating with the idp: ${JSON.stringify(authErr)}`,
    );
    throw new AuthorizationIdpError(
      authErr.data.error,
      authErr.data.error_description,
    );
  }
  return authResParsed.data;
};

/**
 * Utility function to process the DCQL query for PID presentation and to create the authorization response to send to the Issuer.
 * @param params.requestObject - The request object containing the DCQL query
 * @param params.issuerConfig - The Issuer unified configuration
 * @param params.evaluatedDcqlQuery - Credentials that satisfy the request object's DCQL query
 * @returns The authorization response containing the JARM to be sent to the Issuer
 */
const processPidPresentationAndCreateAuthzResponse = async ({
  evaluatedDcqlQuery,
  issuerConfig,
  requestObject,
}: {
  evaluatedDcqlQuery: EvaluatedDcqlQuery;
  issuerConfig: IssuerConfig;
  requestObject: RequestObject;
}): Promise<CreateAuthorizationResponseResult> => {
  const clientMetadata = getEudiClientMetadata(requestObject);
  if (clientMetadata && !requestObject.verifierTrust) {
    throw new IoWalletError("Missing EUDI verifier trust for PID presentation");
  }
  const remotePresentation =
    await RemotePresentationFlow.prepareRemotePresentations(
      evaluatedDcqlQuery,
      requestObject,
    );

  const vp_token = remotePresentation.presentations.reduce(
    (acc, { credentialId, vpToken }) => ({ ...acc, [credentialId]: [vpToken] }),
    {} as Record<string, string[]>,
  );

  return createAuthorizationResponse({
    callbacks: {
      encryptJwe: partialCallbacks.encryptJwe,
      generateRandom: partialCallbacks.generateRandom,
    },
    config: sdkConfigV1_5,
    requestObject,
    rpJwks: clientMetadata ?? {
      encrypted_response_enc_values_supported:
        issuerConfig.encrypted_response_enc_values_supported,
      jwks: { keys: issuerConfig.keys } as JwkSetWithKid,
    },
    vp_token,
  });
};
