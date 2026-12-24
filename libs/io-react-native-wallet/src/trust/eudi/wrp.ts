import {
  type AttestationType,
  LoTEProfile,
  validateWRPAC,
  validateWRPRC,
  verifyWRPAuthorization,
  type WRPAC,
  type WRPEntitlement,
  type WRPRCPayload,
  type X509Chain,
} from "@pagopa/io-wallet-eudi-trust";

import type { LoTEs } from "./lote";

import { Logger, LogLevel } from "../../utils/logging";
import { EudiTrustError } from "../common/errors";
import { trustCallbacks } from "./callbacks";
import {
  REGISTRAR_DATASET_FORMAT,
  REGISTRATION_CERTIFICATE_FORMAT,
} from "./const";
import { verifyRegistrationStatus } from "./registration-status";

export interface EvaluateWrpTrustParams {
  appFetch?: typeof fetch;
  /** The entitlements expected for the interaction, at least one must be registered */
  entitlements: [WRPEntitlement, ...WRPEntitlement[]];
  /** The Lists of Trusted Entities, the WRPAC and WRPRC ones are required */
  lotes: LoTEs;
  /** The attestation types the Wallet-Relying Party must be registered to provide */
  providedAttestations?: AttestationType[];
  /**
   * The attestations about the Wallet-Relying Party, i.e. `issuer_info` or `verifier_info`.
   * They must include a `registration_cert` and a `registrar_dataset` bound to it.
   */
  registrationInfo: undefined | { data: unknown; format: string }[];
  /** The certificate chain starting with the WRPAC, DER encoded in base64 */
  x5c: string[] | undefined;
}

export interface EvaluateWrpTrustResult {
  wrpac: WRPAC;
  wrpacPath: string[];
  wrprc: WRPRCPayload;
}

const wrapError =
  (message: string) =>
  (e: unknown): never => {
    const reason = e instanceof Error ? e.message : String(e);
    Logger.log(LogLevel.ERROR, `${message}: ${reason}`);
    throw new EudiTrustError(message, { reason });
  };

/**
 * Evaluate the trust of a Wallet-Relying Party (Credential Issuer or Relying Party)
 * as per the IT-Wallet EUDIW trust model:
 * 1. validate the Wallet-Relying Party Access Certificate (WRPAC) against the Providers of WRPAC LoTE
 * 2. validate the Wallet-Relying Party Registration Certificate (WRPRC) against the Providers of WRPRC LoTE
 * 3. verify the WRPRC is bound to the WRPAC and to the `registrar_dataset` identifier,
 *    and registers the expected entitlements and attestations
 *
 * The signature of the artifact carrying the WRPAC must be verified separately.
 *
 * @throws {EudiTrustError} If the Wallet-Relying Party is not trusted
 */
export const evaluateWrpTrust = async ({
  appFetch,
  entitlements,
  lotes,
  providedAttestations,
  registrationInfo,
  x5c,
}: EvaluateWrpTrustParams): Promise<EvaluateWrpTrustResult> => {
  const wrpacLote = lotes[LoTEProfile.EUWRPACProvidersList];
  const wrprcLote = lotes[LoTEProfile.EUWRPRCProvidersList];

  if (!wrpacLote || !wrprcLote) {
    throw new EudiTrustError(
      "The Providers of WRPAC and WRPRC Lists of Trusted Entities are required",
    );
  }

  if (!x5c || x5c.length === 0) {
    throw new EudiTrustError("Missing the WRPAC certificate chain (x5c)");
  }

  const { trustAnchor, wrpac } = await validateWRPAC({
    callbacks: trustCallbacks,
    wrpacChain: x5c as X509Chain,
    wrpacLote,
  }).catch(wrapError("Invalid Wallet-Relying Party Access Certificate"));
  if (x5c.includes(trustAnchor)) {
    throw new EudiTrustError("The WRPAC chain must exclude its trust anchor");
  }

  const registrationCert = registrationInfo?.find(
    (info) => info.format === REGISTRATION_CERTIFICATE_FORMAT,
  );

  if (typeof registrationCert?.data !== "string") {
    throw new EudiTrustError(
      "Missing the Wallet-Relying Party Registration Certificate",
    );
  }

  const registration = await validateWRPRC({
    callbacks: trustCallbacks,
    wrprcJwt: registrationCert.data,
    wrprcLote,
  }).catch(wrapError("Invalid Wallet-Relying Party Registration Certificate"));

  const { wrprc } = registration;
  verifyRegistrarDatasetBinding(registrationInfo, wrprc);

  try {
    verifyWRPAuthorization({
      entitlements,
      providedAttestations,
      wrpac,
      wrprc,
    });
  } catch (e) {
    wrapError("The Wallet-Relying Party is not authorized")(e);
  }

  await verifyRegistrationStatus(registration, wrprcLote, appFetch).catch(
    wrapError("Invalid Wallet-Relying Party Registration Certificate status"),
  );
  return { wrpac, wrpacPath: [...x5c, trustAnchor], wrprc };
};

const getIdentifiers = (identifier: unknown): string[] => {
  if (typeof identifier === "string") {
    return [identifier];
  }
  return Array.isArray(identifier)
    ? identifier.filter((id): id is string => typeof id === "string")
    : [];
};

/**
 * The Authorization Subject identified by the WRPRC must also be identified
 * by the `identifier` of the `registrar_dataset`.
 */
const verifyRegistrarDatasetBinding = (
  registrationInfo: EvaluateWrpTrustParams["registrationInfo"],
  wrprc: WRPRCPayload,
) => {
  const registrarDataset = registrationInfo?.find(
    (info) => info.format === REGISTRAR_DATASET_FORMAT,
  )?.data;

  if (!registrarDataset || typeof registrarDataset !== "object") {
    throw new EudiTrustError(
      "Missing the Wallet-Relying Party registrar dataset",
    );
  }

  const identifiers = getIdentifiers(
    (registrarDataset as { identifier?: unknown }).identifier,
  );

  if (!identifiers.includes(wrprc.sub)) {
    throw new EudiTrustError(
      "The registrar dataset does not identify the Wallet-Relying Party",
      { identifiers, reason: "BINDING_FAILED", wrprcSubject: wrprc.sub },
    );
  }
};

/**
 * Check whether a validated Wallet-Relying Party is authorized for an interaction,
 * without throwing. Useful to select the attestation types an Issuer is registered to provide.
 */
export const isWrpAuthorized = (
  params: Parameters<typeof verifyWRPAuthorization>[0],
): boolean => {
  try {
    verifyWRPAuthorization(params);
    return true;
  } catch {
    return false;
  }
};
