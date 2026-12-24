import { z } from "zod";

import { WalletPublicJWK } from "../utils/jwk";
import { UnixTime } from "../utils/zod";

/**
 * For backward compatibility reasons it is still necessary to support the legacy SD-JWT
 * in a few flows (for instance status assertion and presentation of the old eID).
 */
export type SupportedSdJwtLegacyFormat = typeof LEGACY_SD_JWT;
export const LEGACY_SD_JWT = "vc+sd-jwt";

const StatusAssertion = z.object({
  credential_hash_alg: z.literal("sha-256"),
});

const StatusList = z.object({
  idx: z.number(),
  uri: z.string(),
});

/**
 * Type for a Verifiable Credential base SD-JWT.
 * It only contains common claims across versions.
 */
export type SdJwt4VCBase = z.infer<typeof SdJwt4VCBase>;
export const SdJwt4VCBase = z.object({
  header: z.object({
    alg: z.string(),
    kid: z.string(),
    trust_chain: z.array(z.string()).optional(),
    typ: z.enum(["dc+sd-jwt", LEGACY_SD_JWT]),
    vctm: z.array(z.string()).optional(),
    x5c: z.array(z.string()).optional(),
  }),
  payload: z.object({
    _sd: z.array(z.string()),
    _sd_alg: z.literal("sha-256"),
    cnf: z.object({
      jwk: WalletPublicJWK,
    }),
    exp: UnixTime,
    iat: UnixTime.optional(),
    iss: z.string(),
    status: z.union([
      z.object({
        status_list: StatusList,
      }),
      z.object({
        /** @deprecated Use `status.status_list` */
        status_assertion: StatusAssertion,
      }),
    ]),
    sub: z.string(),
    vct: z.string(),
    "vct#integrity": z.string().optional(),
  }),
});

/**
 * Object containing User authentication and User data verification information.
 * Useful to extract the assurance level to determine L2/L3 authentication.
 */
export type Verification = z.infer<typeof Verification>;
export const Verification = z.object({
  assurance_level: z.string(),
  trust_framework: z.string(),
});

/**
 * Metadata for a digital credential. This information is retrieved from the URL defined in the `vct` claim.
 *
 * @see https://italia.github.io/eid-wallet-it-docs/releases/1.0.1/en/credential-data-model.html#digital-credential-metadata-type
 */
export type TypeMetadata = z.infer<typeof TypeMetadata>;
export const TypeMetadata = z.object({
  data_source: z.object({
    authentic_source: z.object({
      contacts: z.array(z.string()),
      homepage_uri: z.url(),
      logo_uri: z.url(),
      organization_code: z.string(),
      organization_name: z.string(),
    }),
    trust_framework: z.string(),
  }),
  description: z.string(),
  name: z.string(),
});
