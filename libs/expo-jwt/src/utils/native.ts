import { requireNativeModule } from "expo";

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

/**
 * Calls the `ExpoJwt` native module. The module is required lazily, so that the
 * functions which don't need it (e.g. `decode`) also work where it is not
 * available, while a missing module makes the calls fail instead of passing
 * silently.
 *
 * @param operation The call to the native module.
 * @returns The result of the operation.
 */
export async function call<T>(
  operation: (module: NativeJwt) => Promise<T>,
): Promise<T> {
  const module = requireNativeModule<NativeJwt>("ExpoJwt");
  return await operation(module);
}
