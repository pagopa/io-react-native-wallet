import type { Signer } from "../../../utils/crypto";
import type { IssuerConfig } from "./IssuerConfig";
import type { RefreshTokenResponse, TokenResponse } from "./types";

export interface AuthorizeAccessApi {
  /**
   * Creates and sends the DPoP Proof JWT to be presented with the authorization code to the /token endpoint of the authorization server
   * for requesting the issuance of an access token bound to the public key of the Wallet Instance contained within the DPoP.
   * This enables the Wallet Instance to request a digital credential.
   * The DPoP Proof JWT is generated according to the section 4.3 of the DPoP RFC 9449 specification.
   * @since 1.0.0
   *
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param code The authorization code returned by {@link completeUserAuthorizationWithQueryMode} or {@link completeUserAuthorizationWithFormPost}
   * @param redirectUri The redirect URI which is the custom URL scheme that the Wallet Instance is registered to handle
   * @param codeVerifier The code verifier returned by {@link startUserAuthorization}
   * @param context.walletInstanceAttestation The Wallet Instance's attestation
   * @param context.wiaSigner The Wallet Instance's signer
   * @param context.dPopSigner The DPoP signer. It must always be bound to a local key (not remote)
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @return The token response containing the access token along with the token request signed with DPoP which has to be used in the {@link obtainCredential} step.
   * @throws {ValidationFailed} if an error occurs while parsing the token response
   * @throws {IssuerResponseError} with a specific code for more context
   */
  authorizeAccess(
    issuerConf: IssuerConfig,
    code: string,
    redirectUri: string,
    codeVerifier: string,
    context: {
      appFetch?: typeof fetch;
      dPopSigner: Signer;
      walletInstanceAttestation: string;
      wiaSigner: Signer;
    },
  ): Promise<{ accessToken: TokenResponse }>;

  /**
   * Obtains a new Access Token from the Token Endpoint using the Refresh Token returned by {@link authorizeAccess}.
   * It is used when the Access Token expired before the deferred credential could be obtained with {@link obtainDeferredCredential}.
   * The Credential Issuer also returns a new Refresh Token, which replaces the previous one.
   * @since 5.0.0
   *
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param refreshToken The Refresh Token returned by {@link authorizeAccess} or by a previous {@link refreshAccessToken}
   * @param context.walletInstanceAttestation The Wallet Instance's attestation
   * @param context.wiaSigner The Wallet Instance's signer
   * @param context.dPopSigner The DPoP signer. It must be the same signer used in {@link authorizeAccess}
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @return The token response containing the new Access Token and Refresh Token
   * @throws {ValidationFailed} if an error occurs while parsing the token response
   * @throws {IssuerResponseError} with code {@link IssuerResponseErrorCodes.RefreshTokenFailed} if the Access Token cannot be refreshed. When `reason.error` is `invalid_grant`, the issuance must be started again.
   */
  refreshAccessToken(
    issuerConf: IssuerConfig,
    refreshToken: string,
    context: {
      appFetch?: typeof fetch;
      dPopSigner: Signer;
      walletInstanceAttestation: string;
      wiaSigner: Signer;
    },
  ): Promise<{ accessToken: RefreshTokenResponse }>;
}
