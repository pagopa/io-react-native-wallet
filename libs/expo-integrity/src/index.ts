import { requireNativeModule } from "expo";
import { Platform } from "react-native";

const integrityErrorCodes = [
  "ATTESTATION_ASSERTION_FAILED",
  "ATTESTATION_ERROR",
  "GENERATION_ASSERTION_FAILED",
  "GENERATION_KEY_FAILED",
  "HARDWARE_ATTESTATION_NOT_SUPPORTED",
  "KEY_ALREADY_EXISTS",
  "KEY_IS_NOT_HARDWARE_BACKED",
  "KEYSTORE_NOT_INITIALIZED",
  "PLATFORM_NOT_SUPPORTED",
  "PREPARE_FAILED",
  "PREPARE_NOT_CALLED",
  "REQUEST_ATTESTATION_FAILED",
  "REQUEST_TOKEN_FAILED",
  "UNSUPPORTED_DEVICE",
  "UNSUPPORTED_SERVICE",
  "WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT",
] as const;
const integrityErrorCodeSet: ReadonlySet<string> = new Set(integrityErrorCodes);

/**
 * ANDROID ONLY. Options of {@link getAttestation}.
 */
export interface AttestationOptions {
  /**
   * Whether the hardware key is attested by an app attest key, generated along
   * with it, when the device supports app attest keys (Android 12, API 31, or
   * later). The backend can pin the public key of the attest key and recognize
   * the fresh attestations of {@link getAttestationAssertion} as coming from the
   * registered device. When the device does not support app attest keys, or the
   * attest key can't be generated, the hardware key is generated without it.
   * False by default.
   */
  useAttestKey?: boolean;
}
/**
 * ANDROID ONLY. Hardware attestation capabilities of the device, returned by
 * {@link getHardwareAttestationCapabilities}.
 */
export interface HardwareAttestationCapabilities {
  /** The API level the device has been launched with. */
  firstApiLevel: number;
  /** Whether the device supports app attest keys (Android 12, API 31, or later). */
  hasAttestKey: boolean;
  /** Whether the device has a StrongBox keystore. */
  hasStrongBox: boolean;
  /**
   * Whether the device supports hardware key attestation, i.e. it has been
   * launched with Android 8.0 (API 26) or later, when it became mandatory.
   */
  isHardwareAttestationSupported: boolean;
  /** Whether Google Play Services is available, as {@link isPlayServicesAvailable}. */
  isPlayServicesAvailable: boolean;
  /** The API level of the running OS. */
  sdkInt: number;
}

/**
 * Error which rejects the promises of the module functions. Its `code` is one
 * of the {@link IntegrityErrorCodes}.
 */
export interface IntegrityError extends Error {
  code: IntegrityErrorCodes;
}

/**
 * Error codes returned by the module. `PLATFORM_NOT_SUPPORTED` is returned on
 * both platforms when a function is not available on the current one.
 *
 * - iOS: `ATTESTATION_ERROR`, `GENERATION_ASSERTION_FAILED`,
 *   `GENERATION_KEY_FAILED` and `UNSUPPORTED_SERVICE`;
 * - Android: `ATTESTATION_ASSERTION_FAILED`,
 *   `HARDWARE_ATTESTATION_NOT_SUPPORTED`, `KEY_ALREADY_EXISTS`,
 *   `KEY_IS_NOT_HARDWARE_BACKED`, `KEYSTORE_NOT_INITIALIZED`, `PREPARE_FAILED`,
 *   `PREPARE_NOT_CALLED`, `REQUEST_ATTESTATION_FAILED`, `REQUEST_TOKEN_FAILED`,
 *   `UNSUPPORTED_DEVICE` and `WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT`.
 */
export type IntegrityErrorCodes = (typeof integrityErrorCodes)[number];

type NativeIntegrity = {
  generateHardwareKey(): Promise<string>;
  generateHardwareSignatureWithAssertion(
    clientData: string,
    hardwareKeyTag: string,
  ): Promise<string>;
  getAttestation(
    challenge: string,
    hardwareKeyTag: string,
    useAttestKey?: boolean,
  ): Promise<string>;
  getAttestationAssertion(
    challenge: string,
    hardwareKeyTag: null | string,
  ): Promise<string>;
  getHardwareAttestationCapabilities(): Promise<HardwareAttestationCapabilities>;
  isAttestationServiceAvailable(): Promise<boolean>;
  isPlayServicesAvailable(): Promise<boolean>;
  prepareIntegrityToken(cloudProjectNumber: string): Promise<void>;
  requestIntegrityToken(requestHash: null | string): Promise<string>;
};

/**
 * IOS ONLY. Generates a hardware key that can be used in the attestation
 * process.
 *
 * If it is not possible to generate the key, the promise is rejected with an
 * {@link IntegrityError}.
 *
 * @returns A promise that resolves to the hardware key tag.
 */
export function generateHardwareKey(): Promise<string> {
  return call(["ios"], (module) => module.generateHardwareKey());
}

/**
 * IOS ONLY. Generates a signature for the given client data with a hardware
 * key.
 *
 * If it is not possible to generate the signature, the promise is rejected
 * with an {@link IntegrityError}.
 *
 * @param clientData The client data to be signed.
 * @param hardwareKeyTag The hardware key to be used in the signature process.
 * @returns A promise that resolves to the base64 encoded assertion.
 */
export function generateHardwareSignatureWithAssertion(
  clientData: string,
  hardwareKeyTag: string,
): Promise<string> {
  return call(["ios"], (module) =>
    module.generateHardwareSignatureWithAssertion(clientData, hardwareKeyTag),
  );
}

/**
 * Generates an attestation for the given challenge and hardware key.
 *
 * If it is not possible to generate the attestation, the promise is rejected
 * with an {@link IntegrityError}.
 *
 * On Android, the hardwareKeyTag is the alias of the hardware key, which is
 * created directly by this module: if a key with the same alias already
 * exists, the promise is rejected. The key is generated in StrongBox when
 * available and in the TEE otherwise, or when the StrongBox generation fails or
 * returns a certificate chain which is not valid. The result is a base64
 * encoded, comma separated list of the base64 encoded certificates of the
 * chain. With the `useAttestKey` option, the key is attested by an app attest
 * key generated at the same security level, see {@link AttestationOptions}:
 * the chain then starts with the certificate of the key, followed by the chain
 * of the attest key.
 *
 * On iOS, the hardwareKeyTag is the hardware key generated by
 * {@link generateHardwareKey} and the result is the base64 encoded App Attest
 * attestation.
 *
 * @param challenge The challenge returned by a backend service.
 * @param hardwareKeyTag The hardware key to be used in the attestation process.
 * @param options ANDROID ONLY. The options of the attestation, ignored on iOS.
 * @returns A promise that resolves to the attestation.
 */
export function getAttestation(
  challenge: string,
  hardwareKeyTag: string,
  options?: AttestationOptions,
): Promise<string> {
  return call(["ios", "android"], (module) =>
    Platform.OS === "android" && options !== undefined
      ? module.getAttestation(
          challenge,
          hardwareKeyTag,
          options.useAttestKey ?? false,
        )
      : module.getAttestation(challenge, hardwareKeyTag),
  );
}

/**
 * ANDROID ONLY. Generates a fresh key attestation to be sent along with each
 * integrity assertion, together with the Play Integrity token when available.
 * The backend can verify it instead of the Play Integrity token when the token
 * is missing or not valid, e.g. on devices without Google Play Services.
 *
 * A temporary key is generated with the challenge in its attestation, then
 * deleted. When the hardware key has been generated by {@link getAttestation}
 * with the `useAttestKey` option, the temporary key is attested by the same
 * attest key, so that the backend can recognize the attestation as coming from
 * the registered device.
 *
 * If it is not possible to generate the attestation, the promise is rejected
 * with an {@link IntegrityError}, e.g. `HARDWARE_ATTESTATION_NOT_SUPPORTED` on
 * devices launched before Android 8.0 or `ATTESTATION_ASSERTION_FAILED`.
 *
 * @param challenge The challenge, e.g. the SHA-256 hex digest of the client
 *   data, also used as Play Integrity request hash. Its max size is 128 bytes.
 * @param hardwareKeyTag The alias of the hardware key generated by
 *   {@link getAttestation}, whose attest key signs the attestation.
 * @returns A promise that resolves to the attestation, in the same format of
 *   {@link getAttestation}.
 */
export function getAttestationAssertion(
  challenge: string,
  hardwareKeyTag?: string,
): Promise<string> {
  return call(["android"], (module) =>
    module.getAttestationAssertion(challenge, hardwareKeyTag ?? null),
  );
}

/**
 * ANDROID ONLY. Gets the hardware attestation capabilities of the device. It
 * is not a security check: it lets the app choose which integrity proofs it
 * can produce. Only a fresh attestation signed by an app attest key can
 * replace Play Integrity, thus a device without Google Play Services needs
 * both `isHardwareAttestationSupported` and `hasAttestKey`.
 *
 * @returns A promise that resolves to the
 *   {@link HardwareAttestationCapabilities} of the device.
 */
export function getHardwareAttestationCapabilities(): Promise<HardwareAttestationCapabilities> {
  return call(["android"], (module) =>
    module.getHardwareAttestationCapabilities(),
  );
}

/**
 * IOS ONLY. Checks if the App Attest service is available on the device.
 *
 * If the service is not available, the promise is rejected with an
 * {@link IntegrityError}.
 *
 * @returns A promise that resolves to true when the service is available.
 */
export function isAttestationServiceAvailable(): Promise<boolean> {
  return call(["ios"], (module) => module.isAttestationServiceAvailable());
}

/**
 * Checks whether a caught value is an error rejected by this module, i.e. an
 * {@link IntegrityError}: an `Error` whose `code` is one of the
 * {@link IntegrityErrorCodes}. It recognizes both the errors returned by the
 * native module and the `PLATFORM_NOT_SUPPORTED` error, so that their `code`
 * and `message` can be read without casting.
 *
 * @param error The caught value.
 * @returns true if the value is an {@link IntegrityError}, false otherwise.
 */
export function isIntegrityError(error: unknown): error is IntegrityError {
  if (!(error instanceof Error) || !("code" in error)) {
    return false;
  }

  return (
    typeof error.code === "string" && integrityErrorCodeSet.has(error.code)
  );
}

/**
 * ANDROID ONLY. Checks whether Google Play Services is available on the device.
 *
 * @returns A promise that resolves to true if Google Play Services is
 *   available, to false otherwise.
 */
export function isPlayServicesAvailable(): Promise<boolean> {
  return call(["android"], (module) => module.isPlayServicesAvailable());
}

/**
 * ANDROID ONLY. Preparation step for a
 * [Play Integrity standard API request](https://developer.android.com/google/play/integrity/standard).
 * It prepares the integrity token provider before obtaining the integrity
 * verdict. It should be called well before the moment an integrity verdict is
 * needed, for example when starting the application. It can also be called time
 * to time to refresh it.
 *
 * @param cloudProjectNumber A Google Cloud project number, which is supposed to
 *   be composed only by numbers.
 * @returns A resolved promise when the preparation is successful, rejected
 *   otherwise when:
 *
 *   - The preparation fails;
 *   - The provided cloudProjectNumber format is incorrect.
 */
export function prepareIntegrityToken(
  cloudProjectNumber: string,
): Promise<void> {
  return call(["android"], (module) =>
    module.prepareIntegrityToken(cloudProjectNumber),
  );
}

/**
 * ANDROID ONLY. Integrity token request step for a
 * [Play Integrity standard API request](https://developer.android.com/google/play/integrity/standard).
 * It requests an integrity token which is then attached to the request to be
 * protected. It should be called AFTER {@link prepareIntegrityToken} has been
 * called and resolved successfully.
 *
 * @param requestHash A digest of all relevant request parameters (e.g. SHA256)
 *   from the user action or server request that is happening. The max size of
 *   this field is 500 bytes. Do not put sensitive information as plain text in
 *   this field.
 * @returns A resolved promise with the token as payload, rejected otherwise
 *   when:
 *
 *   - The integrity token request fails;
 *   - The {@link prepareIntegrityToken} function hasn't been called previously.
 */
export function requestIntegrityToken(requestHash?: string): Promise<string> {
  return call(["android"], (module) =>
    module.requestIntegrityToken(requestHash ?? null),
  );
}

/**
 * Calls the native module when the current platform is supported, otherwise
 * rejects with `PLATFORM_NOT_SUPPORTED`.
 *
 * @param platforms The platforms supported by the operation.
 * @param operation The call to the native module.
 * @returns The result of the operation.
 */
async function call<T>(
  platforms: readonly string[],
  operation: (module: NativeIntegrity) => Promise<T>,
): Promise<T> {
  if (!platforms.includes(Platform.OS)) {
    throw integrityError(
      "PLATFORM_NOT_SUPPORTED",
      `The function is not available on ${Platform.OS}, only on ${platforms.join(" and ")}`,
    );
  }
  const module = requireNativeModule<NativeIntegrity>("ExpoIntegrity");
  return await operation(module);
}

/**
 * Creates an {@link IntegrityError}.
 *
 * @param code The error code.
 * @param message The description of the error.
 * @returns The error.
 */
function integrityError(
  code: IntegrityErrorCodes,
  message: string,
): IntegrityError {
  return Object.assign(new Error(message), { code });
}
