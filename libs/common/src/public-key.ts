import { z } from "zod";

/**
 * An elliptic-curve public JWK with a curve name (`crv`) and both point
 * coordinates (`x` and `y`). Each protocol determines which curves it accepts.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-6.2.1 | RFC 7518, section 6.2.1: EC public keys}
 */
export type ECPublicKey = z.infer<typeof ECPublicKey>;
export const ECPublicKey = z.object({
  crv: z.string().min(1),
  kty: z.enum(["EC"]),
  x: z.string().min(1),
  y: z.string().min(1),
});

/**
 * An RSA public key with a modulus (`n`) and public exponent (`e`).
 * Our ISO device-key schema also requires `alg`, which is optional in a JWK.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-6.3.1 | RFC 7518, section 6.3.1: RSA public keys}
 * @see {@link https://www.rfc-editor.org/rfc/rfc7517#section-4.4 | RFC 7517, section 4.4: algorithm}
 */
export type RSAPublicKey = z.infer<typeof RSAPublicKey>;
export const RSAPublicKey = z.object({
  alg: z.string(),
  e: z.string().min(1),
  kty: z.enum(["RSA"]),
  n: z.string().min(1),
});

/** A wallet public key. Use `kty` to distinguish EC keys from RSA keys. */
export type PublicKey = ECPublicKey | RSAPublicKey;
