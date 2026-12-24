import { requireNativeModule } from "expo";

export type CertificateValidationResult = {
  errorMessage: string;
  isValid: boolean;
  validationStatus: CertificateValidationStatus;
};

export type CertificateValidationStatus =
  | "CERTIFICATE_EXPIRED"
  | "CERTIFICATE_NOT_YET_VALID"
  | "CERTIFICATE_REVOKED"
  | "CRL_EXPIRED"
  | "CRL_FETCH_FAILED"
  | "CRL_PARSE_FAILED"
  | "CRL_REQUIRED_BUT_MISSING_CDP"
  | "CRL_SIGNATURE_INVALID"
  | "INVALID_CHAIN_PATH"
  | "INVALID_TRUST_ANCHOR"
  | "VALID"
  | "VALIDATION_ERROR";

export type PublicKey = {
  crv: "P-256";
  kty: "EC";
  x: string;
  y: string;
};

export type X509CertificateOptions = {
  /** Connection timeout in milliseconds. */
  connectTimeout: number;
  /** Read timeout in milliseconds. */
  readTimeout: number;
  /** Fail if no CRL is published or a published CRL cannot be verified. */
  requireCrl: boolean;
};

type NativeHardwareCrypto = {
  deleteKey(keyTag: string): Promise<void>;
  generate(keyTag: string): Promise<PublicKey>;
  getPublicKeyFixed(keyTag: string): Promise<PublicKey>;
  sign(message: string, keyTag: string): Promise<string>;
  verifyCertificateChain(
    chain: string[],
    trustAnchor: string,
    options: X509CertificateOptions,
  ): Promise<Omit<CertificateValidationResult, "isValid">>;
};

const nativeModule = () =>
  requireNativeModule<NativeHardwareCrypto>("ExpoHardwareCrypto");

/** Deletes the key pair, doing nothing if the tag is absent. */
export async function deleteKey(keyTag: string): Promise<void> {
  await nativeModule().deleteKey(keyTag);
}

/** Creates a hardware-backed P-256 key pair without replacing an existing key. */
export async function generate(keyTag: string): Promise<PublicKey> {
  return nativeModule().generate(keyTag);
}

/** Returns the JWK with 32-byte coordinates encoded as unpadded Base64URL. */
export async function getPublicKeyFixed(keyTag: string): Promise<PublicKey> {
  return nativeModule().getPublicKeyFixed(keyTag);
}

/** Signs UTF-8 text with ECDSA/SHA-256 and returns the Base64-encoded DER signature. */
export async function sign(message: string, keyTag: string): Promise<string> {
  return nativeModule().sign(message, keyTag);
}

/** Validates a leaf-first chain of Base64 DER certificates against a separate anchor. */
export async function verifyCertificateChain(
  chain: string[],
  trustAnchor: string,
  options: X509CertificateOptions,
): Promise<CertificateValidationResult> {
  if (!chain.length) {
    throw new Error("Certificate chain is empty");
  }
  const { errorMessage, validationStatus } =
    await nativeModule().verifyCertificateChain(chain, trustAnchor, options);
  return {
    errorMessage,
    isValid: validationStatus === "VALID",
    validationStatus,
  };
}
