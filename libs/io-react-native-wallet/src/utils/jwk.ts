import { decode, thumbprint } from "@pagopa/expo-jwt";
import { ECPublicKey, JWK, RSAPublicKey } from "@pagopa/io-wallet-common";
import { z } from "zod";

import { base64ToBase64Url } from "./base64";

export { JWK, JWKS } from "@pagopa/io-wallet-common";

// Strip private and symmetric key material from attestations and proofs (RFC 7517, section 9.2).
const publicJwk = JWK.omit({
  d: true,
  dp: true,
  dq: true,
  k: true,
  oth: true,
  p: true,
  q: true,
  qi: true,
});
const ecJwk = publicJwk.extend(ECPublicKey.shape);
// Unlike our ISO device-key schema, RFC 7517 section 4.4 makes `alg` optional.
const rsaJwk = publicJwk.extend(RSAPublicKey.omit({ alg: true }).shape);

/**
 * Public EC and RSA parameters with optional JWK metadata.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-6 | RFC 7518, sections 6.2.1 and 6.3.1}
 */
export const WalletPublicJWK = z.discriminatedUnion("kty", [ecJwk, rsaJwk]);

/**
 * ES256 requires an EC key on P-256, even when the JWK omits `alg`.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-3.4 | RFC 7518, section 3.4: ECDSA}
 */
export const ES256PublicJWK = ecJwk.extend({
  alg: z.literal("ES256").optional(),
  crv: z.literal("P-256"),
  use: z.literal("sig").optional(),
});

/** The protected header and payload returned by {@link decode}, without signature verification. */
export type JWTDecodeResult = ReturnType<typeof decode>;

/**
 * Normalize EC coordinates and RSA public parameters from base64 to base64url.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-6 | RFC 7518, sections 6.2.1 and 6.3.1}
 */
export function fixBase64EncodingOnKey(key: JWK): JWK {
  const { e, n, x, y, ...pk } = key;

  return {
    ...pk,
    ...(x ? { x: base64ToBase64Url(x) } : {}),
    ...(y ? { y: base64ToBase64Url(y) } : {}),
    ...(e ? { e: base64ToBase64Url(e) } : {}),
    ...(n ? { n: base64ToBase64Url(n) } : {}),
  };
}

/**
 * Match the JWE key management algorithm to the key type and declared `use` and `alg`.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-4.3 | RFC 7518, section 4.3: RSA-OAEP}
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-4.6 | RFC 7518, section 4.6: ECDH-ES}
 */
export function isEncryptionKey(key: JWK, alg: string): boolean {
  if (
    (key.use !== undefined && key.use !== "enc") ||
    (key.alg !== undefined && key.alg !== alg)
  ) {
    return false;
  }

  switch (alg) {
    case "ECDH-ES":
      return ecJwk.safeParse(key).success;
    case "RSA-OAEP":
    case "RSA-OAEP-256":
      return rsaJwk.safeParse(key).success;
    default:
      return false;
  }
}

/**
 * Match the JWS signature algorithm to the key type, curve and declared `use` and `alg`.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-3 | RFC 7518, sections 3.3-3.5: RSA and ECDSA signatures}
 */
export function isSigningKey(key: JWK, alg: unknown): boolean {
  if (
    typeof alg !== "string" ||
    (key.use !== undefined && key.use !== "sig") ||
    (key.alg !== undefined && key.alg !== alg)
  ) {
    return false;
  }
  switch (alg) {
    case "ES256":
      return ES256PublicJWK.safeParse(key).success;
    case "ES384":
      return key.crv === "P-384" && ecJwk.safeParse(key).success;
    case "ES512":
      return key.crv === "P-521" && ecJwk.safeParse(key).success;
    default:
      return (
        /^(RS|PS)(256|384|512)$/.test(alg) && rsaJwk.safeParse(key).success
      );
  }
}

/**
 * Compare JWK thumbprints, which exclude optional metadata such as `kid`.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7638#section-3.2 | RFC 7638, section 3.2: thumbprint members}
 * @param jwkA The first JWK
 * @param jwkB The second JWK
 * @returns Whether the thumbprints match
 */
export const isSameThumbprint = async (jwkA: JWK, jwkB: JWK) => {
  const [thumbprintJwkA, thumbprintJwkB] = await Promise.all([
    thumbprint(jwkA),
    thumbprint(jwkB),
  ]);
  return thumbprintJwkA === thumbprintJwkB;
};
