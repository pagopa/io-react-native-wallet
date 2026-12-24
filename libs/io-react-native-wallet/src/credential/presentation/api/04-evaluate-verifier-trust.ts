import type { LoTEs } from "../../../trust/eudi";
import type { VerifierTrust } from "./types";

export interface EvaluateVerifierTrustApi {
  /**
   * Evaluate the trust of a Relying Party using the EUDIW trust model (`x509_hash` Client Identifier Prefix):
   * - the Access Certificate (WRPAC) in the Request Object `x5c` is validated against the Providers of WRPAC LoTE
   * - the Request Object signature is verified with the WRPAC
   * - the Registration Certificate (WRPRC) in `verifier_info` is validated against the Providers of WRPRC LoTE
   * - the WRPRC is bound to the WRPAC and to the `registrar_dataset`, and registers the Service Provider entitlement
   * - the credentials and claims requested in the DCQL query are compared with the scope registered in the WRPRC
   *
   * Credentials or claims outside the registered scope do not make the Relying Party untrusted:
   * they are returned in `unregisteredRequests` and must be shown to the User.
   *
   * Call it after {@link VerifyRequestObjectApi.verifyRequestObject} when the `client_id` uses the `x509_hash` prefix.
   *
   * **Note:** the method is optional and might not be present in the interface. Always check for its presence before calling it.
   * @example
   * if (RemotePresentation.evaluateVerifierTrust) {
   *   await RemotePresentation.evaluateVerifierTrust(requestObjectJwt, { lotes })
   * }
   *
   * @since 1.5.0
   *
   * @param requestObjectJwt The Request Object in JWT format
   * @param ctx.lotes The Lists of Trusted Entities: the Providers of WRPAC and WRPRC ones are required
   * @returns The Relying Party the request is authorized for and the unregistered requests
   * @throws {EudiTrustError} If the Relying Party is not trusted
   */
  evaluateVerifierTrust?(
    requestObjectJwt: string,
    ctx: { appFetch?: typeof fetch; lotes: LoTEs },
  ): Promise<VerifierTrust>;
}
