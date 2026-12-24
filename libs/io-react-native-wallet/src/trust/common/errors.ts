import type { CertificateValidationStatus } from "@pagopa/io-react-native-crypto"; // Ensure this path is correct

import { IoWalletError, serializeAttrs } from "../../utils/errors";

type EudiTrustErrorDetails = Record<string, string | string[] | undefined>;

/**
 * Base class for all federation-specific errors.
 */
export class FederationError extends IoWalletError {
  public readonly details: Record<string, unknown> | undefined;
  constructor(message: string, details?: Record<string, unknown>) {
    super(details ? serializeAttrs({ message, ...details }) : message);
    this.name = this.constructor.name;
    this.details = details;
  }
}

/**
 * General error thrown during the trust chain building process.
 */
export class BuildTrustChainError extends FederationError {
  override code = "ERR_FED_BUILD_TRUST_CHAIN_FAILED";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(
    message: string,
    details?: {
      [key: string]: unknown;
      relyingPartyUrl?: string;
      trustAnchorKid?: string;
    },
  ) {
    super(message, details);
  }
}

/**
 * Error thrown when the EUDI Wallet trust evaluation of an entity fails,
 * for instance when its access or registration certificate is not valid
 * against the Lists of Trusted Entities.
 */
export class EudiTrustError extends IoWalletError {
  override code = "ERR_EUDI_TRUST_FAILED";
  public readonly details: EudiTrustErrorDetails | undefined;
  constructor(message: string, details?: EudiTrustErrorDetails) {
    super(details ? serializeAttrs({ message, ...details }) : message);
    this.name = this.constructor.name;
    this.details = details;
  }
}

export class FederationListParseError extends FederationError {
  override code = "ERR_FED_FEDERATION_LIST_PARSE_FAILED";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(message: string, details: { parseError?: string; url: string }) {
    super(message, details);
  }
}

/**
 * Error thrown when a 'federation_fetch_endpoint' is missing in an entity's configuration.
 */
export class MissingFederationFetchEndpointError extends FederationError {
  override code = "ERR_FED_MISSING_FEDERATION_FETCH_ENDPOINT";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(
    message: string,
    details: { entityBaseUrl: string; missingInEntityUrl: string },
  ) {
    super(message, details);
  }
}

/**
 * Error thrown when the X.509 certificate chain is missing in an entity's configuration.
 */
export class MissingX509CertsError extends FederationError {
  override code = "ERR_FED_MISSING_X509_CERTS";
  constructor(message: string) {
    super(message, undefined);
  }
}

/**
 * Error thrown if the Relying Party is not found in the Trust Anchor's federation list.
 */
export class RelyingPartyNotAuthorizedError extends FederationError {
  override code = "ERR_FED_RELYING_PARTY_NOT_AUTHORIZED";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(
    message: string,
    details: { federationListEndpoint?: string; relyingPartyUrl: string },
  ) {
    super(message, details);
  }
}

/**
 * Error thrown when the Trust Anchor's key is missing a 'kid'.
 */
export class TrustAnchorKidMissingError extends FederationError {
  override code = "ERR_FED_TRUST_ANCHOR_KID_MISSING";
  constructor(message = "Missing 'kid' in provided Trust Anchor key.") {
    super(message, undefined);
  }
}

/**
 * Error thrown when a trust chain is unexpectedly empty.
 */
export class TrustChainEmptyError extends FederationError {
  override code = "ERR_FED_TRUST_CHAIN_EMPTY";
  constructor(message = "Trust chain cannot be empty.") {
    super(message, undefined);
  }
}

/**
 * Error thrown when renewing a trust chain fails.
 * This class itself might be used or could be considered a more general renewal error.
 */
export class TrustChainRenewalError extends FederationError {
  override code = "ERR_FED_TRUST_CHAIN_RENEWAL_FAILED";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(
    message: string,
    details?: { [key: string]: unknown; originalChain?: string[] },
  ) {
    super(message, details);
  }
}

/**
 * Error thrown when a token is unexpectedly missing from a trust chain during processing.
 */
export class TrustChainTokenMissingError extends FederationError {
  override code = "ERR_FED_TRUST_CHAIN_TOKEN_MISSING";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(message: string, details?: { index?: number }) {
    super(message, details);
  }
}

/**
 * Error thrown when an X.509 certificate validation fails.
 * This is used to indicate issues with the certificate chain or signature verification.
 */
export class X509ValidationError extends FederationError {
  override code = "ERR_FED_X509_VALIDATION_FAILED";
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows the `details` type for this error subclass
  constructor(
    message: string,
    details?: {
      [key: string]: unknown;
      kid?: string;
      tokenIndex?: number;
      x509ErrorMessage?: string;
      x509ValidationStatus?: CertificateValidationStatus;
    },
  ) {
    super(message, details);
  }
}
