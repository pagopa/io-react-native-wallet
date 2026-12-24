import { z } from "zod";

import { FederationEntityMetadata } from "../../../trust/common/types";
import { DisclosurePolicy } from "../../../trust/eudi/disclosure-policy";
import { JWK } from "../../../utils/jwk";

const DisplayConfig = z.object({
  locale: z.string(),
  name: z.string(),
});

const ClaimConfig = z.object({
  display: z.array(DisplayConfig).optional(),
  path: z.array(z.union([z.string(), z.number(), z.null()])),
});

/**
 * @deprecated Use `error_description` in the Issuer response: https://italia.github.io/eid-wallet-it-docs/versione-corrente/en/credential-issuer-endpoint.html#credential-response
 */
const LegacyIssuanceErrorSupported = z.object({
  display: z.array(
    z.object({
      description: z.string(),
      locale: z.string(),
      title: z.string(),
    }),
  ),
  status_code: z.number().optional(),
});

const CredentialConfig = z.intersection(
  z.discriminatedUnion("format", [
    z.object({ format: z.literal("dc+sd-jwt"), vct: z.string() }),
    z.object({ doctype: z.string(), format: z.literal("mso_mdoc") }),
  ]),
  z.object({
    /** Trust profile selected during issuer authorization, not supplied by the issuer. */
    attestationKind: z.enum(["pid", "pub-eaa"]).optional(),
    /**
     * @deprecated Use the Credentials Catalogue to get the Auth Source
     */
    authentic_source: z.string().optional(),
    claims: z.array(ClaimConfig),
    display: z.array(DisplayConfig),
    embedded_disclosure_policy: DisclosurePolicy.optional(),
    /**
     * @deprecated Use `error_description` in the Issuer response: https://italia.github.io/eid-wallet-it-docs/versione-corrente/en/credential-issuer-endpoint.html#credential-response
     *
     * Kept for backward compatibility with v0.7.1
     */
    issuance_errors_supported: z
      .record(z.string(), LegacyIssuanceErrorSupported)
      .optional(),
    scope: z.string(),
  }),
);

/**
 * Common Issuer configuration, decoupled from specific IT-Wallet versions.
 */
export type IssuerConfig = z.infer<typeof IssuerConfig>;
export const IssuerConfig = z.object({
  authorization_endpoint: z.string(),
  /**
   * Authorization Servers advertised by the Credential Issuer. Present when the
   * Issuer relies on one or more external Authorization Servers; used to validate
   * the `authorization_server` selected by a credential offer.
   */
  authorization_servers: z.tuple([z.string()], z.string()).optional(),
  credential_configurations_supported: z.record(z.string(), CredentialConfig),
  credential_endpoint: z.string(),
  credential_issuance_batch_size: z.number().optional(),
  credential_issuer: z.string(),
  encrypted_response_enc_values_supported: z.array(z.string()).optional(),
  federation_entity: FederationEntityMetadata,
  keys: z.array(JWK),
  nonce_endpoint: z.string(),
  pushed_authorization_request_endpoint: z.string(),
  /**
   * @deprecated
   */
  response_modes_supported: z.array(z.string()).optional(),
  status_assertion_endpoint: z.string().optional(),
  token_endpoint: z.string(),
});
