import type { AttestationType } from "@pagopa/io-wallet-eudi-trust";

import { decode } from "@pagopa/expo-jwt";
import { WRP_ENTITLEMENTS } from "@pagopa/io-wallet-eudi-trust";
import {
  fetchMetadata,
  type MetadataResponseV1_5,
} from "@pagopa/io-wallet-oid4vci";
import { ValidationError } from "@pagopa/io-wallet-utils";
import { z } from "zod";

import type { IssuanceApi } from "../api";

import { EudiTrustError } from "../../../trust/common/errors";
import {
  evaluateWrpTrust,
  isPidType,
  isWrpAuthorized,
} from "../../../trust/eudi";
import { resolveDisclosurePolicy } from "../../../trust/eudi/disclosure-policy";
import { partialCallbacks } from "../../../utils/callbacks";
import { sdkConfigV1_5 } from "../../../utils/config";
import { Logger, LogLevel } from "../../../utils/logging";
import { mapToIssuerConfig } from "./mappers";

type CredentialConfiguration = NonNullable<
  MetadataResponseV1_5["metadata"]["openid_credential_issuer"]
>["credential_configurations_supported"][string];

// SDK 2.1.1 strips EDP from credential_metadata. Read it only from the authenticated JWT.
const signedConfigurations = z.record(
  z.string(),
  z.object({
    credential_metadata: z.object({
      embedded_disclosure_policy: z.unknown().optional(),
    }),
  }),
);

const toAttestationType = (config: CredentialConfiguration): AttestationType =>
  config.format === "dc+sd-jwt"
    ? { format: config.format, vct: config.vct }
    : { doctype: config.doctype, format: config.format };

const getCredentialType = (type: AttestationType) =>
  type.format === "dc+sd-jwt" ? type.vct : type.doctype;

/**
 * Fetch the signed Credential Issuer metadata and evaluate the Issuer trust
 * with the EUDI Wallet trust model: the metadata must be signed with the
 * Issuer's WRPAC and carry a WRPRC that registers the attestations it provides.
 */
export const evaluateIssuerTrust: IssuanceApi["evaluateIssuerTrust"] = async (
  issuerUrl,
  context = {},
) => {
  const { appFetch = fetch, authorizationServer, lotes } = context;

  if (!lotes) {
    throw new EudiTrustError(
      "The Lists of Trusted Entities are required to evaluate the Issuer trust",
    );
  }

  const issuerMetadata = (await fetchMetadata({
    authorizationServer,
    callbacks: {
      fetch: appFetch,
      verifyJwt: partialCallbacks.verifyJwt,
    },
    config: sdkConfigV1_5,
    credentialIssuerUrl: issuerUrl,
  }).catch((e: unknown) => {
    if (e instanceof ValidationError) {
      throw new EudiTrustError("Invalid signed Credential Issuer metadata", {
        issuerUrl,
        reason: e.message,
      });
    }
    throw e;
  })) as MetadataResponseV1_5;

  const credentialIssuer = issuerMetadata.metadata.openid_credential_issuer;

  if (!credentialIssuer) {
    throw new EudiTrustError("Missing openid_credential_issuer metadata", {
      issuerUrl,
    });
  }

  const { wrpac, wrprc } = await evaluateWrpTrust({
    appFetch,
    entitlements: [
      WRP_ENTITLEMENTS.PID_PROVIDER,
      WRP_ENTITLEMENTS.PUB_EAA_PROVIDER,
    ],
    lotes,
    registrationInfo: credentialIssuer.issuer_info,
    x5c: issuerMetadata.x5c,
  });

  // Only keep the credential configurations the Issuer is registered to provide
  const authorizedConfigurationIds = Object.entries(
    credentialIssuer.credential_configurations_supported,
  ).flatMap(([id, config]) => {
    const attestationType = toAttestationType(config);
    const isPid = isPidType(getCredentialType(attestationType));
    const authorized = isWrpAuthorized({
      entitlements: isPid
        ? [WRP_ENTITLEMENTS.PID_PROVIDER]
        : [WRP_ENTITLEMENTS.PUB_EAA_PROVIDER],
      providedAttestations: [attestationType],
      wrpac,
      wrprc,
    });
    if (!authorized) {
      Logger.log(
        LogLevel.WARN,
        `Credential configuration ${id} is not registered for the Issuer ${issuerUrl}`,
      );
    }
    return authorized ? [id] : [];
  });

  if (authorizedConfigurationIds.length === 0) {
    throw new EudiTrustError(
      "The Issuer is not registered to provide any of its credential configurations",
      { issuerUrl },
    );
  }

  const issuerConf = mapToIssuerConfig({
    authorizedConfigurationIds,
    issuerMetadata,
    organizationName: wrprc.sub_ln ?? wrprc.name,
  });
  const configurations = signedConfigurations.parse(
    decode(issuerMetadata.signed_metadata).payload
      .credential_configurations_supported,
  );
  for (const [id, config] of Object.entries(
    issuerConf.credential_configurations_supported,
  )) {
    const type = config.format === "dc+sd-jwt" ? config.vct : config.doctype;
    config.attestationKind = isPidType(type) ? "pid" : "pub-eaa";
    const policy =
      configurations[id]?.credential_metadata.embedded_disclosure_policy;
    if (policy === undefined) continue;
    if (config.attestationKind === "pid") {
      throw new EudiTrustError(
        "A PID cannot have an embedded disclosure policy",
      );
    }
    config.embedded_disclosure_policy = resolveDisclosurePolicy(
      policy,
      context.preloadedPolicies,
    );
  }
  return { issuerConf };
};
