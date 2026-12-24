import type { RequestObject } from "../../../credential/presentation/api";
import type { EvaluateDcqlQueryApi } from "../../../credential/presentation/api/06-evaluate-dcql-query";
import type { LoTEs } from "../../../trust/eudi";
import type {
  AuthorizationChallengeResult,
  AuthorizationResult,
} from "../../../utils/auth";
import type { Signer } from "../../../utils/crypto";
import type { Out } from "../../../utils/misc";
import type { IssuerConfig } from "./IssuerConfig";

export interface CompleteUserAuthorizationApi {
  /**
   * WARNING: This function must be called after {@link startUserAuthorization}.
   *
   * The generated authUrl must be used to open a browser or webview capable of catching the redirectSchema to perform a get request to the authorization endpoint.
   * Builds the authorization URL to which the end user should be redirected to continue the authentication flow.
   * @since 1.0.0
   *
   * @param issuerRequestUri the URI of the issuer where the request is sent
   * @param clientId Identifies the current client across all the requests of the issuing flow returned by {@link startUserAuthorization}
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param idpHint Unique identifier of the IDP selected by the user (optional)
   * @returns An object containing the authorization URL
   */
  buildAuthorizationUrl(
    issuerRequestUri: string,
    clientId: string,
    issuerConf: IssuerConfig,
    idpHint?: string,
  ): Promise<{ authUrl: string }>;

  /**
   * Complete user authorization when the response mode is "query" and the requested credential is an Electronic Attestation of Attributes (EAA).
   * This type of credentials requires a PID to be presented to complete the authorization process and then obtain an access token.
   * @since 1.3.3
   *
   * @param requestObject The request object containing the necessary parameters for authorization.
   * @param issuerConfig The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param evaluatedDcqlQuery The result of evaluating the request object's DCQL query against the credentials to present.
   * @param redirectUri The client redirect URI to which the authorization server will redirect after completing the authorization process.
   * @returns The authorization response which contains code, state and iss
   */
  completeEaaUserAuthorizationWithQueryMode(
    requestObject: RequestObject,
    issuerConf: IssuerConfig,
    evaluatedDcqlQuery: EvaluatedDcqlQuery,
    redirectUri: string,
    context?: {
      /** Fetch api implementation. Default: built-in fetch. */
      appFetch?: typeof fetch;
      /** Function to fetch the final redirect uri; it allows full control on how redirects are handled. If not provided, `appFetch` is used. */
      fetchFinalRedirectUri?: (url: string) => Promise<string | undefined>;
    },
  ): Promise<AuthorizationResult>;

  /**
   * WARNING: This function must be called after obtaining the authorization redirect URL from the webviews (SPID and CIE L3) or browser for CIEID.
   *
   * Complete User authorization via strong identification when the response mode is "query" and the request credential is a PersonIdentificationData.
   * This function parses the authorization redirect URL to extract the authorization response.
   * @since 1.0.0
   *
   * @param authRedirectUrl The URL to which the end user should be redirected to start the authentication flow
   * @returns the authorization response which contains code, state and iss
   */
  completePidUserAuthorizationWithQueryMode(
    authRedirectUrl: string,
  ): Promise<AuthorizationResult>;

  /**
   * WARNING: This function must be called after {@link getRequestedCredentialToBePresented} and after evaluating the request object's DCQL query with {@link EvaluateDcqlQueryApi.evaluateDcqlQuery}. The next function to be called is {@link authorizeAccess}.
   *
   * The interface of the phase to complete User authorization via presentation of existing credentials when the response mode is "form_post.jwt".
   * The information is obtained by performing a POST request to the endpoint received in the response_uri field of the requestObject, where the Authorization Response payload is posted.
   * Following this,the redirect_uri from the response is used to obtain the final authorization response.
   * @since 1.0.0
   *
   * @param requestObject The request object containing the necessary parameters for authorization.
   * @param evaluatedDcqlQuery The result of evaluating the request object's DCQL query against the credentials to present.
   * @param appFetch (optional) fetch api implementation. Default: built-in fetch
   * @returns the authorization response which contains code, state and iss
   * @throws {ValidationFailed} if an error while validating the response
   */
  completeUserAuthorizationWithFormPostJwtMode(
    requestObject: RequestObject,
    issuerConf: IssuerConfig,
    evaluatedDcqlQuery: EvaluatedDcqlQuery,
    context: {
      appFetch?: typeof fetch;
      wiaSigner: Signer;
    },
  ): Promise<AuthorizationResult>;

  /**
   * WARNING: this function must be called after obtaining the authorization redirect URL from the webviews (SPID and CIE L3) or browser for CIEID, and the PID
   * issuance requires a MRTD PoP challenge.
   * @since 1.0.0
   *
   * @param authRedirectUrl The URL to which the end user should be redirected to start the MRTD PoP validation flow
   * @returns the authorization response which contains the challenge
   */
  continueUserAuthorizationWithMRTDPoPChallenge(
    authRedirectUrl: string,
  ): Promise<AuthorizationChallengeResult>;

  /**
   * WARNING: This function must be called after {@link startUserAuthorization}. The next step is evaluating the returned request object's DCQL query with {@link EvaluateDcqlQueryApi.evaluateDcqlQuery}.
   *
   * The interface of the phase to complete User authorization via presentation of existing credentials when the response mode is "form_post.jwt".
   * It is used as a first step to complete the user authorization by obtaining the requested credential to be presented from the authorization server.
   * The information is obtained by performing a GET request to the authorization endpoint with request_uri and client_id parameters.
   * @since 1.0.0
   *
   * @param issuerRequestUri the URI of the issuer where the request is sent
   * @param clientId Identifies the current client across all the requests of the issuing flow returned by {@link startUserAuthorization}
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param appFetch (optional) fetch api implementation. Default: built-in fetch
   * @param lotes Required for x509_hash PID presentations. Check the returned verifierTrust and obtain consent before completing authorization.
   * @returns the request object which contains the credential to be presented in order to obtain the requested credential
   * @throws {ValidationFailed} if an error while validating the response
   */
  getRequestedCredentialToBePresented(
    issuerRequestUri: string,
    clientId: string,
    issuerConf: IssuerConfig,
    appFetch?: typeof fetch,
    lotes?: LoTEs,
  ): Promise<RequestObject>;
}

export type EvaluatedDcqlQuery = Out<EvaluateDcqlQueryApi["evaluateDcqlQuery"]>;
