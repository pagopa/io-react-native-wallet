import type { WRPRCPayload } from "@pagopa/io-wallet-eudi-trust";

import type { RelyingPartyConfig } from "../api/RelyingPartyConfig";
import type {
  RequestObject,
  UnregisteredRequest,
  VerifierInfo,
  VerifierTrust,
} from "../api/types";

import { RelyingPartyEntityConfiguration } from "../../../trust/v1.5.0/types";
import { createMapper } from "../../../utils/mappers";
import { RawRequestObject } from "./types";

export const mapToRelyingPartyConfig = createMapper<
  RelyingPartyEntityConfiguration,
  RelyingPartyConfig
>(({ payload }) => {
  const { federation_entity, openid_credential_verifier } = payload.metadata;

  return {
    encrypted_response_enc_values_supported:
      openid_credential_verifier.encrypted_response_enc_values_supported,
    federation_entity,
    jwks: openid_credential_verifier.jwks,
    subject: payload.sub,
  };
});

export const mapToRequestObject = createMapper<RawRequestObject, RequestObject>(
  ({ header, payload }) => ({
    client_id: payload.client_id,
    client_metadata: payload.client_metadata,
    dcql_query: payload.dcql_query,
    iss: payload.iss ?? "",
    nonce: payload.nonce,
    response_mode: payload.response_mode,
    response_type: payload.response_type,
    response_uri: payload.response_uri,
    state: payload.state,
    trust_chain: header.trust_chain,
    verifier_info: payload.verifier_info as undefined | VerifierInfo[],
    x5c: header.x5c,
  }),
);

export const mapToVerifierTrust = createMapper<
  {
    intermediated: boolean;
    unregisteredRequests: UnregisteredRequest[];
    wrpacPath: string[];
    wrprc: WRPRCPayload;
  },
  VerifierTrust
>(({ intermediated, unregisteredRequests, wrpacPath, wrprc }) => ({
  intermediated,
  relyingParty: {
    entitlements: wrprc.entitlements,
    identifier: wrprc.sub,
    infoUri: wrprc.info_uri,
    intendedUseId: wrprc.intended_use_id,
    legalName:
      wrprc.sub_ln ?? [wrprc.sub_gn, wrprc.sub_fn].filter(Boolean).join(" "),
    name: wrprc.name,
    privacyPolicy: wrprc.privacy_policy,
    purpose: wrprc.purpose,
    serviceDescription: wrprc.srv_description?.flat(),
    supportUri: wrprc.support_uri,
  },
  unregisteredRequests,
  wrpacPath,
}));
