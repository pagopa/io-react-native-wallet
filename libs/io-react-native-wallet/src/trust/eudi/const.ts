/**
 * The format of the Registration Certificate found in the Issuer metadata
 * (`issuer_info`) or in the Verifier Request Object (`verifier_info`).
 */
export const REGISTRATION_CERTIFICATE_FORMAT = "registration_cert";

/** Format of the registration information about a Wallet-Relying Party in `issuer_info` and `verifier_info` */
export const REGISTRAR_DATASET_FORMAT = "registrar_dataset";

/**
 * Service types of the Attestation Providers in the Lists of Trusted Entities (ETSI TS 119 602).
 */
export const SERVICE_TYPES = {
  PID_ISSUANCE: "http://uri.etsi.org/19602/SvcType/PID/Issuance",
  PUB_EAA_ISSUANCE: "http://uri.etsi.org/19602/SvcType/PubEAA/Issuance",
} as const;

/**
 * Credential types that identify a PID, by format.
 */
export const PID_VCT_PREFIX = "urn:eudi:pid:";
export const PID_DOCTYPE_PREFIX = "eu.europa.ec.eudi.pid.";
