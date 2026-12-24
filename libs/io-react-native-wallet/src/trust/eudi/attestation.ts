import {
  LoTEProfile,
  validateCertificateChainAgainstLoTE,
  type X509Chain,
} from "@pagopa/io-wallet-eudi-trust";

import type { LoTEs } from "./lote";

import { Logger, LogLevel } from "../../utils/logging";
import { EudiTrustError } from "../common/errors";
import { trustCallbacks } from "./callbacks";
import { PID_DOCTYPE_PREFIX, PID_VCT_PREFIX, SERVICE_TYPES } from "./const";

export type AttestationKind = "pid" | "pub-eaa";

/**
 * Only PID types identify their trust profile without additional provider evidence.
 * @param credentialType The `vct` of a SD-JWT VC or the `doctype` of a mdoc
 */
export const isPidType = (credentialType: string): boolean =>
  credentialType.startsWith(PID_VCT_PREFIX) ||
  credentialType.startsWith(PID_DOCTYPE_PREFIX);

const loteByKind = {
  pid: {
    profile: LoTEProfile.EUPIDProvidersList,
    serviceTypeIdentifier: SERVICE_TYPES.PID_ISSUANCE,
  },
  "pub-eaa": {
    profile: LoTEProfile.EUPubEAAProvidersList,
    serviceTypeIdentifier: SERVICE_TYPES.PUB_EAA_ISSUANCE,
  },
} as const;

/**
 * Validate the signer certificate chain of an attestation (PID or PuB-EAA)
 * against the Trust Anchors published in the applicable List of Trusted Entities,
 * as per the EUDIW Attestation Signature Validation.
 *
 * @param chain The signer certificate chain, DER encoded in base64, leaf first
 * @param kind The kind of attestation
 * @param lotes The Lists of Trusted Entities
 * @returns The Trust Anchor that validated the chain
 * @throws {EudiTrustError} If the chain is not valid
 */
export const validateAttestationChain = async (
  chain: string[],
  kind: AttestationKind,
  lotes: LoTEs,
): Promise<string> => {
  const { profile, serviceTypeIdentifier } = loteByKind[kind];
  const lote = lotes[profile];

  if (!lote) {
    throw new EudiTrustError(
      `The ${profile} List of Trusted Entities is required`,
    );
  }

  if (chain.length === 0) {
    throw new EudiTrustError("Missing the attestation signer certificate");
  }

  try {
    return await validateCertificateChainAgainstLoTE({
      callbacks: trustCallbacks,
      chain: chain as X509Chain,
      lote,
      profile,
      serviceTypeIdentifier,
    });
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    Logger.log(LogLevel.ERROR, `Invalid attestation signer: ${reason}`);
    throw new EudiTrustError("Invalid attestation signer certificate chain", {
      reason,
    });
  }
};
