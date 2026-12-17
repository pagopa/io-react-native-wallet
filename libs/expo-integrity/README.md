# Expo Integrity

Expo module for Android Play Integrity and hardware key attestation, and iOS
App Attest. Import the functions from `@io-app/expo-integrity`. A
custom development build is required; Expo Go does not include this module.

The API retains `isPlayServicesAvailable`, `prepareIntegrityToken`,
`requestIntegrityToken`, `isAttestationServiceAvailable`,
`generateHardwareKey`, `getAttestation` and
`generateHardwareSignatureWithAssertion`. Errors are rejected with `Error`
instances whose `code` identifies the integrity error and whose `message`
describes it, followed by the native error message when available. Handle the
errors by their `code`: the messages are meant for logs and may change.

Catch the rejection and use `isIntegrityError` to narrow its type before
reading `code` and `message`:

```ts
import {
  generateHardwareKey,
  isIntegrityError,
} from "@io-app/expo-integrity";

try {
  await generateHardwareKey();
} catch (error: unknown) {
  if (!isIntegrityError(error)) throw error;

  const { code, message } = error;
  // Handle the integrity error
}
```

On Android, enable Play Integrity for the application in Google Play, obtain
the Google Cloud project number and call `prepareIntegrityToken` before
requesting a token. `getAttestation` creates a hardware-backed key using the
provided alias, which must not already exist. The key is generated in
StrongBox when available and in the TEE otherwise. It is also generated in the
TEE if StrongBox generation fails or returns an invalid certificate chain,
which can happen on some StrongBox implementations. Its result is a
base64-encoded comma-separated list of base64 certificates.

On iOS, enable the App Attest capability and use the appropriate
`com.apple.developer.devicecheck.appattest-environment` entitlement and
provisioning profile. Generate a key before attesting it; an App Attest key
can only be attested once. The result and the assertion are base64-encoded
Apple CBOR objects.

Use fresh server-provided challenges and verify attestations, assertions and
integrity tokens on a trusted backend. The example screen generates values
but does not perform backend verification.
