const expoJwtErrorCodes = [
  "ENCRYPTION_FAILED",
  "THUMBPRINT_FAILED",
  "UNPACK_SIGNATURE_FAILED",
  "VERIFY_FAILED",
] as const;
const expoJwtErrorCodeSet: ReadonlySet<string> = new Set(expoJwtErrorCodes);

/**
 * Error codes of the native module, on both platforms:
 *
 * - `VERIFY_FAILED`: the JWS signature could not be verified (`isSignatureValid`, `verify`);
 * - `THUMBPRINT_FAILED`: the JWK thumbprint could not be computed (`thumbprint`);
 * - `UNPACK_SIGNATURE_FAILED`: the ASN.1/DER signature could not be transcoded (`JWT.sign`);
 * - `ENCRYPTION_FAILED`: the JWE could not be produced (`EncryptJwe.encrypt`).
 */
export type ExpoJwtErrorCodes = (typeof expoJwtErrorCodes)[number];

/**
 * Error which rejects the promises of the native module. Its `code` is one of
 * the {@link ExpoJwtErrorCodes}, its `message` contains the native error message.
 */
export interface ExpoJwtError extends Error {
  code: ExpoJwtErrorCodes;
}

/**
 * Checks whether the given value is an {@link ExpoJwtError}.
 */
export function isExpoJwtError(error: unknown): error is ExpoJwtError {
  if (!(error instanceof Error) || !("code" in error)) {
    return false;
  }
  return typeof error.code === "string" && expoJwtErrorCodeSet.has(error.code);
}
