import type { IntegrityContext } from "@pagopa/io-react-native-wallet";

import {
  generateHardwareKey,
  generateHardwareSignatureWithAssertion,
  getAttestationAssertion,
  getAttestation as getAttestationIntegrity,
  getHardwareAttestationCapabilities,
  type HardwareAttestationCapabilities,
  isAttestationServiceAvailable,
  prepareIntegrityToken,
  requestIntegrityToken,
} from "@pagopa/expo-integrity";
import { sign } from "@pagopa/io-react-native-crypto";
import { CBOR } from "@pagopa/io-react-native-iso18013";
import { sha256 } from "js-sha256";
import { Platform } from "react-native";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";

import { base64ToBase64Url, base64UrlToBase64 } from "./base64";

/**
 * Type returned by the getHardwareSignatureWithAuthData function of {@link IntegrityContext}.
 * It contains the signature and the integrity proofs: the authenticator data, i.e. the iOS assertion
 * or the Android Play Integrity token, and on Android the fresh hardware key attestation.
 */
export interface HardwareSignatureWithAuthData {
  authenticatorData?: string;
  hardwareKeyAttestation?: string;
  signature: string;
}

// CBOR.decode returns CBOR byte strings as base64url, the backend expects base64
const Base64UrlToBase64 = z.string().transform(base64UrlToBase64);

/**
 * iOS App Attest assertion: a CBOR map with the `signature` and `authenticatorData` byte strings.
 */
const DecodedAssertion = z.object({
  authenticatorData: Base64UrlToBase64,
  signature: Base64UrlToBase64,
});

/**
 * Decodes a base64 CBOR iOS assertion into base64 encoded `signature` and `authenticatorData`.
 */
const decodeAssertion = async (
  assertion: string,
): Promise<HardwareSignatureWithAuthData> =>
  DecodedAssertion.parseAsync(await CBOR.decode(assertion));

/**
 * ANDROID ONLY. Checks whether the device can produce a fresh hardware key attestation which the Wallet
 * Provider accepts in place of Play Integrity: the device must support hardware key attestation and app
 * attest keys, as only an attestation signed by the attest key pinned at registration can replace it.
 * @param capabilities - the hardware attestation capabilities of the device.
 * @returns true if the hardware integrity proof is supported, false otherwise.
 */
const isHardwareIntegrityProofSupported = ({
  hasAttestKey,
  isHardwareAttestationSupported,
}: HardwareAttestationCapabilities) =>
  isHardwareAttestationSupported && hasAttestKey;

/**
 * ANDROID ONLY. Requests in parallel the Play Integrity token and, when supported, a fresh hardware key
 * attestation signed by the attest key of the hardware key. Both use the SHA-256 hex digest of the client
 * data. The Wallet Provider verifies the attestation when the token is missing or not valid.
 * @param hardwareKeyTag - the hardware key tag.
 * @param clientData - the client data as a string.
 * @returns a promise that resolves with the available proofs, or rejects with the Play Integrity error
 * when both fail.
 */
const getAndroidIntegrityProofs = async (
  hardwareKeyTag: string,
  clientData: string,
) => {
  const clientDataHash = sha256(clientData);
  const capabilities = await getHardwareAttestationCapabilities();
  const [token, keyAttestation] = await Promise.allSettled([
    requestIntegrityToken(clientDataHash),
    isHardwareIntegrityProofSupported(capabilities)
      ? getAttestationAssertion(clientDataHash, hardwareKeyTag)
      : Promise.resolve(undefined),
  ]);
  const authenticatorData =
    token.status === "fulfilled" ? token.value : undefined;
  const hardwareKeyAttestation =
    keyAttestation.status === "fulfilled" ? keyAttestation.value : undefined;
  if (token.status === "rejected" && !hardwareKeyAttestation) {
    throw token.reason;
  }
  return {
    ...(authenticatorData && { authenticatorData }),
    ...(hardwareKeyAttestation && { hardwareKeyAttestation }),
  };
};

/**
 * Generates the hardware signature with the authentication data. The implementation differs between iOS and Android.
 * This will later be used to verify the signature on the server side.
 * @param hardwareKeyTag - the hardware key tag to use for the signature.
 * @param clientData - the client data as a string.
 * @returns a function that takes the client data as string and returns a promise that resolves with the signature and the authenticator data or rejects with an error.
 */
const getHardwareSignatureWithAuthData = (
  hardwareKeyTag: string,
  clientData: string,
): Promise<HardwareSignatureWithAuthData> =>
  Platform.select({
    android: async () => {
      const signature = await sign(clientData, hardwareKeyTag);
      const proofs = await getAndroidIntegrityProofs(
        hardwareKeyTag,
        clientData,
      );
      return { ...proofs, signature };
    },
    default: async () => Promise.reject(new Error("Unsupported platform")),
    ios: async () => {
      const base64KeyTag = base64UrlToBase64(hardwareKeyTag);
      const assertion = await generateHardwareSignatureWithAssertion(
        clientData,
        base64KeyTag,
      );
      return await decodeAssertion(assertion);
    },
  })();

/**
 * Generates the hardware backed key for the current platform. iOS or Android are supported.
 * @returns a promise that resolves with the key tag as string or rejects with an error.
 */
const generateIntegrityHardwareKeyTag = () =>
  Platform.select({
    android: async () =>
      // The key is generated by getAttestation on Android.
      uuidv4().toString(),
    default: () => Promise.reject(new Error("Unsupported platform")),
    ios: async () => {
      const key = await generateHardwareKey();
      return base64ToBase64Url(key);
    },
  })();

/**
 * Ensures the integrity service is ready on the device.
 * On Android it is ready when Google Play Services is available, or when the device supports the hardware
 * integrity proof (see {@link isHardwareIntegrityProofSupported}), e.g. GrapheneOS or iodéOS without Google
 * Play Services. The failure of the Play Integrity token preparation is propagated only when the hardware
 * integrity proof is not supported.
 * @param googleCloudProjectNumber - the Google Cloud Project Number to use for the integrity service on Android.
 * @returns a promise with resolves with a boolean value indicating wheter or not the integrity service is available.
 */
const ensureIntegrityServiceIsReady = (googleCloudProjectNumber?: string) =>
  Platform.select({
    android: async () => {
      const capabilities = await getHardwareAttestationCapabilities();
      const isHardwareProofSupported =
        isHardwareIntegrityProofSupported(capabilities);
      if (!capabilities.isPlayServicesAvailable) {
        return isHardwareProofSupported;
      }
      if (!googleCloudProjectNumber) {
        throw new Error("Google Cloud Project Number is required for Android");
      }
      try {
        await prepareIntegrityToken(googleCloudProjectNumber);
      } catch (error) {
        if (!isHardwareProofSupported) {
          throw error;
        }
      }
      return true;
    },
    default: () => Promise.reject(new Error("Unsupported platform")),
    ios: async () => await isAttestationServiceAvailable(),
  })();

/**
 * Ensures that the hardwareKeyTag as padding added before calling {@link getAttestationIntegrity}.
 * On Android the hardware key is attested by an app attest key when supported, which the Wallet Provider
 * pins to recognize the fresh hardware key attestations of the device.
 */
const getAttestation = (challenge: string, hardwareKeyTag: string) =>
  Platform.select({
    android: () =>
      getAttestationIntegrity(challenge, hardwareKeyTag, {
        useAttestKey: true,
      }),
    default: () => Promise.reject(new Error("Unsupported platform")),
    ios: () =>
      getAttestationIntegrity(challenge, base64UrlToBase64(hardwareKeyTag)),
  })();

const getIntegrityContext = (hardwareKeyTag: string): IntegrityContext => ({
  getAttestation: (nonce: string) => getAttestation(nonce, hardwareKeyTag),
  getHardwareKeyTag: () => hardwareKeyTag,
  getHardwareSignatureWithAuthData: (clientData) =>
    getHardwareSignatureWithAuthData(hardwareKeyTag, clientData),
});

export {
  ensureIntegrityServiceIsReady,
  generateIntegrityHardwareKeyTag,
  getIntegrityContext,
};
