# @pagopa/io-wallet-common

Shared TypeScript types, Zod schemas and native error guards for IO Wallet.
No React Native runtime is required.

```sh
pnpm add @pagopa/io-wallet-common
```

```ts
import { JWKS, type KeySigner, type PublicKey } from "@pagopa/io-wallet-common";

const keys = JWKS.parse({ keys: [{ kty: "RSA", n: "AQAB", e: "AQAB" }] });

function getPublicKey(signer: KeySigner<PublicKey>): Promise<PublicKey> {
  return signer.getPublicKey();
}
```

`nativeErrorGuard` builds a type guard for `NativeError` from a list of native error codes.

## Key schemas and standards

[RFC 7517, section 4](https://www.rfc-editor.org/rfc/rfc7517#section-4) defines
the fields common to JSON Web Keys. [RFC 7518, section 6](https://www.rfc-editor.org/rfc/rfc7518#section-6)
defines the additional parameters for each key type.

- `JWK` requires a string `kty`. It accepts optional metadata (`use`, `key_ops`,
  `alg`, `kid` and X.509 fields) and parameters for EC, RSA and symmetric keys.
  `ext` is the [Web Crypto extractability flag](https://www.w3.org/TR/webcrypto/#JsonWebKey-dictionary),
  not an RFC 7517 field.
- `JWKS` requires a `keys` array and allows mixed key types
  ([RFC 7517, section 5](https://www.rfc-editor.org/rfc/rfc7517#section-5)).
  Use `jwkSet(schema)` when every entry must satisfy a narrower schema.
- `ECPublicKey` requires `kty: "EC"`, `crv`, `x` and `y`
  ([RFC 7518, section 6.2.1](https://www.rfc-editor.org/rfc/rfc7518#section-6.2.1)).
- `RSAPublicKey` requires `kty: "RSA"`, `n` and `e`
  ([RFC 7518, section 6.3.1](https://www.rfc-editor.org/rfc/rfc7518#section-6.3.1)).
  It also requires `alg` for this repository's ISO device-key schema.
  [RFC 7517, section 4.4](https://www.rfc-editor.org/rfc/rfc7517#section-4.4)
  makes `alg` optional, so the wallet accepts RSA public JWKs without it.

These schemas check structure, not key encoding or cryptographic validity.
For example, `JWK.parse` can accept a key that the wallet cannot use for ES256:
that algorithm requires an EC key on P-256
([RFC 7518, section 3.4](https://www.rfc-editor.org/rfc/rfc7518#section-3.4)).

Wallet signers conventionally use the [RFC 7638 JWK thumbprint](https://www.rfc-editor.org/rfc/rfc7638#section-3)
as `kid`. [RFC 7517, section 4.5](https://www.rfc-editor.org/rfc/rfc7517#section-4.5)
does not prescribe how to generate a key ID.
