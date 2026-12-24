import * as z from "zod";

import { WalletPublicJWK } from "../../utils/jwk";
import { UnixTime } from "../../utils/zod";

export const Jwt = z.object({
  header: z.object({
    alg: z.string(),
    kid: z.string(),
    trust_chain: z.array(z.string()).optional(),
    typ: z.string(),
    x5c: z.array(z.string()).optional(),
  }),
  payload: z.object({
    cnf: z.object({
      jwk: z.intersection(
        WalletPublicJWK,
        // this key requires a kid because it must be referenced for DPoP
        z.object({ kid: z.string() }),
      ),
    }),
    exp: UnixTime,
    iat: UnixTime,
    iss: z.string(),
  }),
});
