import { X509 } from "jsrsasign";
import { z } from "zod";

import type { VerifierTrust } from "../../credential/presentation/api/types";
import type { ClaimPath } from "./scope";

import { convertBase64DerToPem } from "../../utils/crypto";
import { EudiTrustError } from "../common/errors";

const rule = z.discriminatedUnion("policy_type", [
  z.object({ policy_type: z.literal("no_policy") }),
  z.object({
    authorized_parties: z
      .array(
        z
          .object({
            entitlement_uri: z.url().optional(),
            identifier: z.string().min(1).optional(),
            subject_dn: z.string().min(1).optional(),
          })
          .refine(({ entitlement_uri, identifier, subject_dn }) =>
            Boolean(identifier || entitlement_uri || subject_dn),
          ),
      )
      .min(1),
    policy_type: z.literal("authorized_rp_only"),
  }),
  z.object({
    policy_type: z.literal("specific_root_of_trust"),
    trusted_roots: z
      .array(
        z.object({
          issuer_dn: z.string().min(1),
          serial_number: z.string().regex(/^(?:0x)?[0-9a-f]+$/i),
        }),
      )
      .min(1),
  }),
]);

const attributeRule = z.object({
  id: z.literal("it-wallet-attribute-rule"),
  path: z
    .array(z.union([z.string(), z.number().int().nonnegative(), z.null()]))
    .min(1),
  rule,
});

const policyData = rule.and(
  z.object({
    extensions: z
      .array(z.looseObject({ id: z.string() }))
      .transform((items) =>
        items.filter(({ id }) => id === "it-wallet-attribute-rule"),
      )
      .pipe(z.array(attributeRule))
      .optional(),
    policy_info_url: z.url().optional(),
    policy_uri: z.url().optional(),
  }),
);

export const DisclosurePolicy = z
  .object({
    policy_data: policyData,
    policy_uri: z.url(),
  })
  .refine(
    ({ policy_data, policy_uri }) =>
      policy_data.policy_uri === undefined ||
      policy_data.policy_uri === policy_uri,
  );
export type DisclosurePolicy = z.infer<typeof DisclosurePolicy>;

export const resolveDisclosurePolicy = (
  input: unknown,
  preloaded: DisclosurePolicy[] = [],
): DisclosurePolicy => {
  const reference = z
    .object({ policy_data: z.unknown().optional(), policy_uri: z.url() })
    .parse(input);
  const resolved = DisclosurePolicy.safeParse(
    reference.policy_data === undefined
      ? preloaded.find((policy) => policy.policy_uri === reference.policy_uri)
      : reference,
  );
  if (!resolved.success) {
    throw new EudiTrustError(
      "Invalid or unresolved embedded disclosure policy",
    );
  }
  return resolved.data;
};

const normalizeDn = (dn: string) =>
  dn
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s*=\s*/g, "=")
    .replace(/,\s+/g, ",")
    .trim();

const matchesCertificate = (
  certificate: string,
  issuer: string,
  serial: string,
) => {
  const x509 = new X509();
  x509.readCertPEM(convertBase64DerToPem(certificate));
  const expected = /^[0-9]+$/.test(serial)
    ? serial
    : `0x${serial.replace(/^0x/i, "")}`;
  if (BigInt(`0x${x509.getSerialNumberHex()}`) !== BigInt(expected))
    return false;
  const dn = x509
    .getIssuer()
    .array.reverse()
    .map((rdn) =>
      rdn
        .map(
          ({ type, value }) =>
            `${type}=${value.replace(/[,+"\\<>;]/g, "\\$&")}`,
        )
        .join("+"),
    )
    .join(",");
  return normalizeDn(dn) === normalizeDn(issuer);
};

const permits = (
  policy: z.infer<typeof rule>,
  { relyingParty, wrpacPath }: VerifierTrust,
) => {
  switch (policy.policy_type) {
    case "authorized_rp_only":
      return policy.authorized_parties.some(
        ({ entitlement_uri, identifier }) =>
          identifier === relyingParty.identifier ||
          (entitlement_uri !== undefined &&
            relyingParty.entitlements.includes(entitlement_uri)),
      );
    case "no_policy":
      return true;
    case "specific_root_of_trust":
      return policy.trusted_roots.some(({ issuer_dn, serial_number }) =>
        wrpacPath.some((certificate) =>
          matchesCertificate(certificate, issuer_dn, serial_number),
        ),
      );
  }
};

// Selecting a whole object also discloses its nested attributes. A null
// segment in a claim path matches array indices, not arbitrary property names.
const overlaps = (a: ClaimPath, b: ClaimPath) =>
  a.slice(0, b.length).every((part, index) => {
    const other = b[index];
    return (
      part === other ||
      (part === null && typeof other === "number") ||
      (other === null && typeof part === "number")
    );
  });

/** Evaluate the credential and the selected attribute paths before asking for consent. */
export const evaluateDisclosurePolicy = (
  policy: DisclosurePolicy,
  verifier: VerifierTrust,
  paths: ClaimPath[],
) => {
  const { policy_data: data } = resolveDisclosurePolicy(policy);
  const credentialAllowed = permits(data, verifier);
  const deniedPaths = paths.filter((path) =>
    data.extensions?.some(
      (extension) =>
        overlaps(extension.path, path) && !permits(extension.rule, verifier),
    ),
  );
  return { credentialAllowed, deniedPaths, infoUrl: data.policy_info_url };
};
