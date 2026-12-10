import { decode as decodeJwt } from "@io-app-it-wallet/expo-jwt";

import { KeyAttestationJwt } from "./types";

/**
 * Decode a given JWT to get the parsed Key Attestation object they define.
 * It ensures the provided data is in a valid shape, but it DOES NOT verify the signature.
 */
export function decode(token: string): KeyAttestationJwt {
  const decodedJwt = decodeJwt(token);
  return KeyAttestationJwt.parse({
    header: decodedJwt.protectedHeader,
    payload: decodedJwt.payload,
  });
}
