# Expo JWT

Expo module to decode, sign, verify and encrypt JSON Web Tokens. Import the
functions from `@io-app/expo-jwt`. A custom development build is
required; Expo Go does not include this module.

It is the monorepo successor of
[`@pagopa/io-react-native-jwt`](https://github.com/pagopa/io-react-native-jwt)
`3.0.0` and keeps its public API. To migrate, replace the import specifier
`@pagopa/io-react-native-jwt` with `@io-app/expo-jwt`.

Signature verification, JWK thumbprints, JWE encryption and the ECDSA signature
transcoding rely on native libraries:

- 🤖 [nimbus-jose-jwt](https://bitbucket.org/connect2id/nimbus-jose-jwt) on Android
- 📱 [JOSESwift](https://github.com/airsidemobile/JOSESwift/) on iOS

Native errors are rejected with `Error` instances whose `code` is one of the
`JwtErrorCodes` (`VERIFY_FAILED`, `THUMBPRINT_FAILED`,
`UNPACK_SIGNATURE_FAILED`, `ENCRYPTION_FAILED`) and whose `message` contains the
native error message. Use `isJwtError` to narrow the type before reading
them. Errors raised by the JS layer (e.g. claims validation) are `JOSEError`
subclasses. The native module is required when a function needs it: if it is
missing (e.g. in Expo Go or in Jest without mocking it), the call is rejected.
Functions which don't need it, such as `decode`, work anyway.

## Usage

### Decode a JWT

```ts
import { decode } from "@io-app/expo-jwt";

const { protectedHeader, payload } = decode("eyJ0eXAiOiJlbnRpdHktc3.....");
```

### Verify a JWT

Verifies the signature and validates the JWT Claims Set.

```ts
import { verify } from "@io-app/expo-jwt";

const pubJwk = {
  crv: "P-256",
  kty: "EC",
  x: "qrJrj.....",
  y: "1H0cW.....",
};
const { protectedHeader, payload } = await verify(jwt, pubJwk, {
  requiredClaims: ["iss", "sub"],
  typ: "jwt",
});
```

`verify` also accepts a JWK set: the key is selected by the `kid` of the JWT
header. Use `getRemoteJWKSet(url)` to fetch the JWK set from a remote endpoint.

### Verify a JWT signature (JWS)

```ts
import { isSignatureValid } from "@io-app/expo-jwt";

const isValid = await isSignatureValid(jwt, pubJwk);
```

### Create and sign a JWT

The signer exposes the public key, which determines the `alg` header, and signs
with the paired private key. For EC keys the signature MUST be ASN.1/DER
encoded, the same format returned by the Secure Enclave or the TEE: it is
transcoded to the JOSE format automatically
([RFC7515](https://datatracker.ietf.org/doc/html/rfc7515#appendix-A.3.1)). For
RSA keys the signature MUST be base64 encoded.

```ts
import { JWT, type JWTSigner } from "@io-app/expo-jwt";

const signer: JWTSigner = {
  getPublicKey: async () => userDefinedPublicKey(),
  sign: (value) => userDefinedSign(value),
};

const signedJwt = await new JWT(signer).setPayload({ metadata: "demo" }).setProtectedHeader({ typ: "JWT" }).setAudience("demo").setExpirationTime("1h").setIssuedAt().sign();
```

Use `UnsecuredJWT` to encode and decode unsecured (`alg: none`) JWTs.

### Encrypt a payload (JWE)

```ts
import { EncryptJwe } from "@io-app/expo-jwt";

const jwe = await new EncryptJwe(plaintext, {
  alg: "ECDH-ES",
  enc: "A256GCM",
}).encrypt(pubJwk);
```

Supported `alg` values are `ECDH-ES`, `RSA-OAEP` and `RSA-OAEP-256`; supported
`enc` values are `A128CBC-HS256`, `A256CBC-HS512`, `A128GCM` and `A256GCM`.

### Handle native errors

```ts
import { isJwtError, thumbprint } from "@io-app/expo-jwt";

try {
  await thumbprint(pubJwk);
} catch (error: unknown) {
  if (!isJwtError(error)) throw error;

  const { code, message } = error;
  // Handle the native error
}
```

### JWK thumbprint

```ts
import { thumbprint } from "@io-app/expo-jwt";

const kid = await thumbprint(pubJwk);
```

## Example

Select **Libraries**, then **Expo JWT**, from the home screen of the
[example app](../../apps/example-app/README.md)
to exercise the native operations on a device.

## License

See [LICENSE](LICENSE) and [NOTICE](NOTICE).
