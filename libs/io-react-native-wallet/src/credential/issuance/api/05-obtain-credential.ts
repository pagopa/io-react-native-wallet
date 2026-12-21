import type { Signer } from "../../../utils/crypto";
import type { Out } from "../../../utils/misc";
import type { AuthorizeAccessApi } from "./04-authorize-access";
import type { IssuerConfig } from "./IssuerConfig";
import type { ObtainCredentialResult, TokenResponse } from "./types";

export interface ObtainCredentialApi {
  /**
   * Obtains the credential from the issuer.
   * The key pair of the credentialSigner is used for Openid4vci proof JWT to be presented with the Access Token and the DPoP Proof JWT at the Credential Endpoint
   * of the Credential Issuer to request the issuance of a credential linked to the public key contained in the JWT proof.
   * The Openid4vci proof JWT incapsulates the nonce extracted from the token response from the {@link authorizeAccess} step.
   * The credential request is sent to the Credential Endpoint of the Credential Issuer via HTTP POST with the type of the credential, its format, the access token and the JWT proof.
   * @since 1.0.0
   *
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param accessToken The access token response returned by {@link authorizeAccess}
   * @param clientId The client id returned by {@link startUserAuthorization}
   * @param credentialDefinition The credential definition of the credential to be obtained returned by {@link authorizeAccess}
   * @param context.credentialSigner The signer used to obtain the credential
   * @param context.dPopSigner The DPoP signer. It must always be bound to a local key (not remote)
   * @param context.keyAttestation (optional) The Key Attestation JWT bound to the provided credentialSigner
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @returns The {@link ObtainCredentialResult}: the `immediate` result contains the credential, while the `deferred` result
   * contains the `transactionId` to obtain the credential later with {@link obtainDeferredCredential}
   */
  obtainCredential(
    issuerConf: IssuerConfig,
    accessToken: Out<AuthorizeAccessApi["authorizeAccess"]>["accessToken"],
    clientId: string,
    credentialDefinition: {
      credential_configuration_id: string;
      credential_identifier?: string;
    },
    context: {
      appFetch?: typeof fetch;
      credentialSigner: Signer;
      dPopSigner: Signer;
      keyAttestation?: string;
    },
  ): Promise<ObtainCredentialResult>;

  /**
   * Obtains a batch of credentials from the issuer.
   * The batch includes the same credential format and dataset with different cryptographic data.
   * For this reason, the function accepts a list of {@link Signer}; the rest of the parameters are the same as {@link obtainCredential}.
   * @since 1.3.3
   *
   * @returns The {@link ObtainCredentialResult}: the `immediate` result contains the list of credentials issued in the batch,
   * while the `deferred` result contains the `transactionId` to obtain the whole batch later with {@link obtainDeferredCredential}
   */
  obtainCredentialsBatch(
    issuerConf: IssuerConfig,
    accessToken: Out<AuthorizeAccessApi["authorizeAccess"]>["accessToken"],
    clientId: string,
    credentialDefinition: {
      credential_configuration_id: string;
      credential_identifier: string;
    },
    context: {
      appFetch?: typeof fetch;
      credentialSigners: Signer[];
      dPopSigner: Signer;
      keyAttestation?: string;
    },
  ): Promise<ObtainCredentialResult>;

  /**
   * Obtains a deferred credential from the Deferred Endpoint of the Credential Issuer, using the `transactionId`
   * returned by {@link obtainCredential} or {@link obtainCredentialsBatch} in a `deferred` result.
   * The request must be sent after at least `interval` seconds. If the credential is still not ready,
   * a new `deferred` result is returned and the request must be repeated after the new `interval`.
   * When the Access Token is expired, a new one can be obtained with {@link refreshAccessToken}.
   * @since 5.0.0
   *
   * @param issuerConf The issuer configuration returned by {@link evaluateIssuerTrust}
   * @param accessToken The Access Token returned by {@link authorizeAccess} or {@link refreshAccessToken}
   * @param deferredCredential.credential_configuration_id The credential configuration ID of the requested credential
   * @param deferredCredential.transaction_id The transaction ID returned in the `deferred` result
   * @param context.dPopSigner The DPoP signer. It must be the same signer used to obtain the Access Token
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @returns The {@link ObtainCredentialResult}, with all the credentials of the batch when the result is `immediate`
   * @throws {ValidationFailed} if the Credential Issuer does not have a Deferred Endpoint or the response is invalid
   * @throws {IssuerResponseError} with code {@link IssuerResponseErrorCodes.InvalidTransactionId} if the transaction ID is invalid or expired,
   * meaning that the issuance must be started again
   */
  obtainDeferredCredential(
    issuerConf: IssuerConfig,
    accessToken: Pick<TokenResponse, "access_token">,
    deferredCredential: {
      credential_configuration_id: string;
      transaction_id: string;
    },
    context: {
      appFetch?: typeof fetch;
      dPopSigner: Signer;
    },
  ): Promise<ObtainCredentialResult>;
}
