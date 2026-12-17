import { requireOptionalNativeModule } from "expo";

import type { JWEHeaderParameters, JWK } from "../types";

type NativeJwt = {
  enc(
    plaintext: string,
    header: JWEHeaderParameters & { alg: string; enc: string },
    jwk: JWK,
  ): Promise<string>;
  thumbprint(jwk: JWK): Promise<string>;
  unpackBerEncodedASN1(
    signature: string,
    coordinateOctetLength: number,
  ): Promise<string>;
  verify(token: string, jwk: JWK): Promise<boolean>;
};

// Fake implementation used when the native module is not available, e.g. deviceless testing.
const fallback = {
  unpackBerEncodedASN1: (signature: string) => Promise.resolve(signature),
} as unknown as NativeJwt;

export const ExpoJwt: NativeJwt =
  requireOptionalNativeModule<NativeJwt>("ExpoJwt") ?? fallback;
