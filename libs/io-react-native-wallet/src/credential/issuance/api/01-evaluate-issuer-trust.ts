import type { LoTEs } from "../../../trust/eudi";
import type { DisclosurePolicy } from "../../../trust/eudi/disclosure-policy";
import type { IssuerConfig } from "./IssuerConfig";

export interface EvaluateIssuerTrustApi {
  /**
   * The Issuer trust evaluation phase.
   * Fetch the Issuer's configuration and verify trust.
   * @since 1.0.0
   *
   * @param issuerUrl The base url of the Issuer
   * @param context.appFetch (optional) fetch api implementation. Default: built-in fetch
   * @param context.authorizationServer (optional) Authorization Server URL selected
   *   from a credential offer. When provided it must match one of the Credential
   *   Issuer metadata `authorization_servers`. Only honored from v1.3.3 onwards.
   * @param context.lotes The Lists of Trusted Entities obtained with `Trust.bootstrapLoTEs`,
   *   used to evaluate the Issuer trust with the EUDI Wallet trust model. Required from v1.5.0 onwards,
   *   where the Providers of WRPAC and WRPRC lists must be available.
   * @returns The Issuer's configuration. From v1.5.0 onwards, only the credential configurations
   *   the Issuer is registered to provide are included.
   */
  evaluateIssuerTrust(
    issuerUrl: string,
    ctx?: {
      appFetch?: typeof fetch;
      authorizationServer?: string;
      lotes?: LoTEs;
      /** Locally provisioned policies, matched by exact URI. Never fetched over the network. */
      preloadedPolicies?: DisclosurePolicy[];
    },
  ): Promise<{ issuerConf: IssuerConfig }>;
}
