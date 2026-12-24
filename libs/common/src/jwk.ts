import { z } from "zod";

/**
 * JSON Web Key. This general schema requires only `kty`; protocols must
 * validate the parameters required for the selected key type and algorithm.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7517#section-4 | RFC 7517, section 4: common JWK members}
 * @see {@link https://www.rfc-editor.org/rfc/rfc7518#section-6 | RFC 7518, section 6: key-type parameters}
 */
export type JWK = z.infer<typeof JWK>;
export const JWK = z.object({
  /** Algorithm */
  alg: z.string().optional(),
  crv: z.string().optional(),
  d: z.string().optional(),
  dp: z.string().optional(),
  dq: z.string().optional(),
  e: z.string().optional(),
  /** Web Crypto `JsonWebKey` extractability flag, not part of RFC 7517. */
  ext: z.boolean().optional(),
  k: z.string().optional(),
  /** Key operations */
  key_ops: z.array(z.string()).optional(),
  /** Key ID */
  kid: z.string().optional(),
  /** Key type */
  kty: z.string(),
  n: z.string().optional(),
  /** Additional prime factors for multi-prime RSA keys (RFC 7518, section 6.3.2.7). */
  oth: z
    .array(
      z.object({
        d: z.string().optional(),
        r: z.string().optional(),
        t: z.string().optional(),
      }),
    )
    .optional(),
  p: z.string().optional(),
  q: z.string().optional(),
  qi: z.string().optional(),
  /** Public key use */
  use: z.string().optional(),
  x: z.string().optional(),
  y: z.string().optional(),
  /** X.509 certificate chain */
  // eslint-disable-next-line perfectionist/sort-objects -- Preserve Expo JWT serialization order.
  x5c: z.array(z.string()).optional(),
  /** X.509 certificate SHA-1 thumbprint */
  x5t: z.string().optional(),
  /** X.509 certificate SHA-256 thumbprint */
  "x5t#S256": z.string().optional(),
  /** X.509 URL */
  x5u: z.string().optional(),
});

/** Validate each entry in the RFC 7517 section 5.1 `keys` array with the supplied schema. */
export const jwkSet = <Key extends z.ZodType<JWK>>(key: Key) =>
  z.object({ keys: z.array(key) });

/**
 * A JSON Web Key Set that can contain different key types.
 * @see {@link https://www.rfc-editor.org/rfc/rfc7517#section-5 | RFC 7517, section 5: JWK Set format}
 */
export type JWKS = z.infer<typeof JWKS>;
export const JWKS = jwkSet(JWK);

/**
 * Signs values without exposing the private key to the caller.
 * @typeParam Key The public key format returned by the signer. Defaults to
 * the general {@link JWK} type so callers can supply a protocol-specific subtype.
 */
export type KeySigner<Key extends JWK = JWK> = {
  /** Wallet convention: use the RFC 7638 section 3 JWK thumbprint as `kid`. */
  getPublicKey: () => Promise<Key>;
  /** Sign the unmodified value. Return DER for EC keys or base64 for RSA keys. */
  sign: (value: string) => Promise<string>;
};
