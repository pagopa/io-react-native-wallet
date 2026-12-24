import type { MetadataResponseV1_5 } from "@pagopa/io-wallet-oid4vci";
import type { ParsedAuthorizeRequestResult } from "@pagopa/io-wallet-oid4vp";

import type { RequestObject } from "../../../credential/presentation";
import type { JWK } from "../../../utils/jwk";

import { createMapper } from "../../../utils/mappers";
import { assert } from "../../../utils/misc";
import { IssuerConfig } from "../api/IssuerConfig";

type CredentialConfigurations =
  IssuerConfig["credential_configurations_supported"];
type OpenIdCredentialIssuer =
  MetadataResponseV1_5["metadata"]["openid_credential_issuer"];

const mapCredentialConfigurationsSupported = (
  oidIssuer: NonNullable<OpenIdCredentialIssuer>,
  authorizedConfigurationIds: string[],
): CredentialConfigurations =>
  Object.entries(oidIssuer.credential_configurations_supported)
    .filter(([key]) => authorizedConfigurationIds.includes(key))
    .reduce((acc, [key, config]) => {
      acc[key] = {
        ...(config.format === "dc+sd-jwt"
          ? { format: config.format, vct: config.vct }
          : { doctype: config.doctype, format: config.format }),
        claims:
          config.credential_metadata.claims?.map((claim) => ({
            display: claim.display,
            path: claim.path,
          })) ?? [],
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- value validated as defined above
        display: config.credential_metadata.display!,
        issuance_errors_supported: config.issuance_errors_supported,
        scope: config.scope,
      };
      return acc;
    }, {} as CredentialConfigurations);

export const mapToIssuerConfig = createMapper<
  {
    /** The credential configurations the Issuer is registered to provide */
    authorizedConfigurationIds: string[];
    issuerMetadata: MetadataResponseV1_5;
    /** The Issuer name from its Registration Certificate */
    organizationName?: string;
  },
  IssuerConfig
>(
  ({ authorizedConfigurationIds, issuerMetadata, organizationName }) => {
    const {
      oauth_authorization_server,
      openid_credential_issuer,
      openid_credential_verifier,
    } = issuerMetadata.metadata;

    assert(
      oauth_authorization_server,
      "oauth_authorization_server is required in Issuer metadata",
    );
    assert(
      openid_credential_issuer,
      "openid_credential_issuer is required in Issuer metadata",
    );

    const [display] = openid_credential_issuer.display ?? [];

    return {
      authorization_endpoint: oauth_authorization_server.authorization_endpoint,
      authorization_servers: openid_credential_issuer.authorization_servers,
      credential_configurations_supported: mapCredentialConfigurationsSupported(
        openid_credential_issuer,
        authorizedConfigurationIds,
      ),
      credential_endpoint: openid_credential_issuer.credential_endpoint,
      credential_issuance_batch_size:
        openid_credential_issuer.batch_credential_issuance?.batch_size,
      credential_issuer: openid_credential_issuer.credential_issuer,
      encrypted_response_enc_values_supported:
        openid_credential_verifier?.encrypted_response_enc_values_supported,
      // There is no federation entity in the EUDI Wallet trust model:
      // the display information is taken from the metadata and the Registration Certificate.
      federation_entity: {
        logo_uri: display?.logo?.uri,
        organization_name: organizationName ?? display?.name,
      },
      keys: [
        ...openid_credential_issuer.jwks.keys,
        ...oauth_authorization_server.jwks.keys,
      ] as JWK[],
      nonce_endpoint: openid_credential_issuer.nonce_endpoint ?? "",
      pushed_authorization_request_endpoint:
        oauth_authorization_server.pushed_authorization_request_endpoint,
      token_endpoint: oauth_authorization_server.token_endpoint,
    };
  },
  { outputSchema: IssuerConfig }, // Output validation for extra-safety
);

export const mapToRequestObject = createMapper<
  ParsedAuthorizeRequestResult,
  RequestObject
>(({ header, payload }) => ({
  ...payload,
  iss: payload.iss ?? "",
  trust_chain: header.trust_chain,
  x5c: header.x5c as string[] | undefined,
}));
