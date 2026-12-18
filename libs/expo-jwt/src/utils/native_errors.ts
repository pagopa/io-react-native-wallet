const jwtErrorCodes = [
  "ENCRYPTION_FAILED",
  "THUMBPRINT_FAILED",
  "UNPACK_SIGNATURE_FAILED",
  "VERIFY_FAILED",
] as const;
const jwtErrorCodeSet: ReadonlySet<string> = new Set(jwtErrorCodes);

/**
 * Error codes of the native module, on both platforms:
 *
 * - `VERIFY_FAILED`: the JWS signature could not be verified (`isSignatureValid`, `verify`);
 * - `THUMBPRINT_FAILED`: the JWK thumbprint could not be computed (`thumbprint`);
 * - `UNPACK_SIGNATURE_FAILED`: the ASN.1/DER signature could not be transcoded (`JWT.sign`);
 * - `ENCRYPTION_FAILED`: the JWE could not be produced (`EncryptJwe.encrypt`).
 */
export type JwtErrorCodes = (typeof jwtErrorCodes)[number];

/**
 * Error which rejects the promises of the native module. Its `code` is one of
 * the {@link JwtErrorCodes}, its `message` contains the native error message.
 */
export interface JwtError extends Error {
  code: JwtErrorCodes;
}

/**
 * Checks whether the given value is an {@link JwtError}.
 */
export function isJwtError(error: unknown): error is JwtError {
  if (!(error instanceof Error) || !("code" in error)) {
    return false;
  }
  return typeof error.code === "string" && jwtErrorCodeSet.has(error.code);
}
