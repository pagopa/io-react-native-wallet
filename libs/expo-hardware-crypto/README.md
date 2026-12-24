# @pagopa/expo-hardware-crypto

An Expo module for hardware-backed P-256 keys and X.509 certificate validation.
It requires a native build. Key operations require a physical device with a
Secure Enclave (iOS) or hardware-backed Android Keystore (StrongBox or TEE).
There is no software or RSA fallback.

```ts
import {
  deleteKey,
  generate,
  getPublicKeyFixed,
  sign,
} from "@pagopa/expo-hardware-crypto";

await generate("wallet-key"); // Rejects if the tag already exists.
const jwk = await getPublicKeyFixed("wallet-key");
const signature = await sign("signing input", "wallet-key");
await deleteKey("wallet-key"); // Also succeeds if the key is absent.
```

`generate` and `getPublicKeyFixed` return an EC JWK with 32-byte coordinates
encoded as unpadded Base64URL. Existing hardware-backed P-256 keys remain
accessible by their original tags. `sign` signs UTF-8 text with ECDSA/SHA-256
and returns the DER signature encoded as standard Base64.

`verifyCertificateChain(chain, trustAnchor, options)` takes a leaf-first array
of Base64 DER certificates and a separate Base64 DER trust anchor. It returns
`{ isValid, validationStatus, errorMessage }`. `connectTimeout` and `readTimeout`
are in milliseconds. A verified revocation always fails validation. With
`requireCrl: true`, validation also fails if no certificate publishes a CRL
distribution point or if any certificate that does has no usable CRL.
