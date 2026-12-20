# Expo Integrity

Expo module for Android Play Integrity and hardware key attestation, and iOS
App Attest. Import the functions from `@pagopa/expo-integrity`. A
custom development build is required; Expo Go does not include this module.

The API retains `isPlayServicesAvailable`, `prepareIntegrityToken`,
`requestIntegrityToken`, `isAttestationServiceAvailable`,
`generateHardwareKey`, `getAttestation` and
`generateHardwareSignatureWithAssertion`. On Android it adds
`getHardwareAttestationCapabilities` and `getAttestationAssertion`, see
[Hardware key attestation without Play Integrity](#hardware-key-attestation-without-play-integrity).
Errors are rejected with `Error` instances whose `code` identifies the
integrity error and whose `message` describes it, followed by the native error
message when available. Handle the errors by their `code`: the messages are
meant for logs and may change.

Catch the rejection and use `isIntegrityError` to narrow its type before
reading `code` and `message`:

```ts
import {
  generateHardwareKey,
  isIntegrityError,
} from "@pagopa/expo-integrity";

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

## Hardware key attestation without Play Integrity

Devices without a Play Integrity verdict, such as those running GrapheneOS or
iodéOS with a locked bootloader, which have no Google Play Services or only an
alternative to them, can be verified through hardware key attestation, as
described by the
[GrapheneOS attestation compatibility guide](https://grapheneos.org/articles/attestation-compatibility-guide).
On Android the app can send a fresh key attestation along with each integrity
assertion, which the backend verifies when the Play Integrity token is missing
or not valid.

```ts
import { getAttestation, getAttestationAssertion, getHardwareAttestationCapabilities, requestIntegrityToken } from "@pagopa/expo-integrity";

// Registration: the hardware key is attested by an app attest key
const attestation = await getAttestation(nonce, keyAlias, {
  useAttestKey: true,
});

// Each assertion: both proofs, with the SHA-256 hex digest of the client data
const { hasAttestKey, isHardwareAttestationSupported } = await getHardwareAttestationCapabilities();
const [token, keyAttestation] = await Promise.allSettled([requestIntegrityToken(clientDataHash), isHardwareAttestationSupported && hasAttestKey ? getAttestationAssertion(clientDataHash, keyAlias) : Promise.resolve(undefined)]);
```

- `getHardwareAttestationCapabilities` returns `sdkInt`, `firstApiLevel`,
  `isHardwareAttestationSupported`, `hasStrongBox`, `hasAttestKey` and
  `isPlayServicesAvailable`. It is not a security check: it lets the app choose
  which proofs it can produce. Hardware key attestation is supported on devices
  launched with Android 8.0 (API 26) or later, when it became mandatory. The
  first API level is read from the `ro.product.first_api_level` system
  property.
- With `useAttestKey: true`, `getAttestation` generates an **app attest key**
  (`<keyAlias>_attest_key`, Android 12 or later with
  `FEATURE_KEYSTORE_APP_ATTEST_KEY`) at the same security level of the hardware
  key, and attests the hardware key with it. Both keys follow the StrongBox to
  TEE fallback. The chain is the certificate of the hardware key followed by the
  chain of the attest key. When the device does not support app attest keys, or
  the attest key can't be generated, the hardware key is generated without it.
  The option is ignored on iOS.
- `getAttestationAssertion` generates a temporary key with the challenge in its
  attestation, returns its chain in the same format of `getAttestation` and
  deletes the key. When the hardware key has an attest key, the temporary key
  is attested by it. It rejects with `HARDWARE_ATTESTATION_NOT_SUPPORTED` on
  devices launched before Android 8.0 and with `ATTESTATION_ASSERTION_FAILED`
  when the attestation can't be generated.

**Why the attest key is required.** Any device with a locked bootloader can
generate a valid fresh attestation, and its verified boot state and key
identify the OS, not the individual device. The attest key never leaves the
secure hardware of the registered device: by pinning its public key at
registration, the backend recognizes the fresh attestations signed by it as
coming from that device. The backend should therefore accept a fresh
attestation in place of Play Integrity only for a device registered with an
attest key, and only when the attestation reports the signing certificate of
the app. Devices without app attest keys keep requiring Play Integrity: stock
devices running Android 8–11, and devices launched before Android 12 that
still use Keymaster after an update, such as the Pixel 4 and 4a running
iodéOS.
