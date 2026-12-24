import type {
  GetX509CertificateMetadataCallback,
  VerifyX509CertificateChainCallback,
  X509CertificateMetadata,
} from "@pagopa/io-wallet-eudi-trust";

import { type CallbackContext } from "@pagopa/io-wallet-utils";
import { X509, zulutodate } from "jsrsasign";
import { z } from "zod";

import { partialCallbacks } from "../../utils/callbacks";
import {
  convertBase64DerToPem,
  getSigninJwkFromCert,
} from "../../utils/crypto";
import { Logger, LogLevel } from "../../utils/logging";
import { verifyX509Chain } from "../../utils/x509";

const ORGANIZATION_IDENTIFIER_OID = "2.5.4.97";

// ETSI TS 119 411-8 GEN-6.6.1-07: id-at-telephoneNumber in a SAN
// otherName carries an X.520 PrintableString.
const telephoneName = z.object({
  oid: z.literal("2.5.4.20"),
  value: z.object({ prnstr: z.object({ str: z.string().regex(/\d/) }) }),
});
const email = z.email({ pattern: z.regexes.rfc5322Email });
const website = z.httpUrl();

const getContactNames = (x509: X509) => {
  const emails: string[] = [];
  const phoneNumbers: string[] = [];
  const uris: string[] = [];
  for (const name of x509.getExtSubjectAltName()?.array ?? []) {
    if (!name) continue;
    if ("rfc822" in name && email.safeParse(name.rfc822).success) {
      emails.push(name.rfc822);
    } else if ("uri" in name && website.safeParse(name.uri).success) {
      uris.push(name.uri);
    } else if ("other" in name) {
      const phone = telephoneName.safeParse(name.other);
      if (phone.success) phoneNumbers.push(phone.data.value.prnstr.str);
    }
  }
  return { emails, phoneNumbers, uris };
};

type DistinguishedName = Record<string, string>;

const parseDistinguishedName = (dn: string): DistinguishedName =>
  Object.fromEntries(
    dn
      .split("/")
      .filter(Boolean)
      .map((rdn) => {
        const separator = rdn.indexOf("=");
        return [rdn.slice(0, separator), rdn.slice(separator + 1)];
      }),
  );

const getOrganizationIdentifier = (dn: DistinguishedName) =>
  dn.organizationIdentifier ?? dn[ORGANIZATION_IDENTIFIER_OID];

export const getX509CertificateMetadata: GetX509CertificateMetadataCallback = (
  certificate,
) => {
  const x509 = new X509();
  x509.readCertPEM(convertBase64DerToPem(certificate));

  const subject = parseDistinguishedName(x509.getSubjectString());
  const issuer = parseDistinguishedName(x509.getIssuerString());
  const authorityKeyIdentifier = x509.getExtAuthorityKeyIdentifier()?.kid?.hex;
  const keyUsage = x509.getExtKeyUsageString();
  const policies = x509.getExtCertificatePolicies()?.array as
    | undefined
    | { array?: { cps?: string }[]; policyoid: string }[];

  return {
    authorityKeyIdentifier,
    country: subject.C,
    isCA: x509.getExtBasicConstraints()?.cA === true,
    issuerOrganizationIdentifier: getOrganizationIdentifier(issuer),
    keyUsage: keyUsage ? keyUsage.split(",") : undefined,
    notAfter: zulutodate(x509.getNotAfter()),
    notBefore: zulutodate(x509.getNotBefore()),
    organizations: subject.O ? [subject.O] : [],
    policies: policies?.map(({ array, policyoid }) => ({
      cpsUris: (array ?? []).flatMap(({ cps }) => (cps ? [cps] : [])),
      oid: policyoid,
    })),
    publicJwk: getSigninJwkFromCert(
      convertBase64DerToPem(certificate),
    ) as X509CertificateMetadata["publicJwk"],
    subject: {
      commonName: subject.CN,
      countryName: subject.C,
      givenName: subject.GN,
      organizationIdentifier: getOrganizationIdentifier(subject),
      organizationName: subject.O,
      serialNumber: subject.serialNumber,
      surname: subject.SN,
    },
    subjectAltNames: getContactNames(x509),
  };
};

const NO_REV_AVAIL = "2.5.29.56";
const ETSI_VAL_ASSURED_CERT_MOD = "0.4.0.194121.2.1";

// The native validator skips certificates without a distribution point when
// another certificate in the same chain publishes one.
const requiresCrl = (certificate: string) => {
  const x509 = new X509();
  x509.readCertPEM(convertBase64DerToPem(certificate));
  if (x509.getExtCRLDistributionPointsURI()?.length) return true;
  if (
    x509.getExtInfo(NO_REV_AVAIL) &&
    x509.getExtInfo(ETSI_VAL_ASSURED_CERT_MOD)
  ) {
    return false;
  }
  throw new Error("Missing certificate revocation distribution point");
};

export const verifyX509CertificateChain: VerifyX509CertificateChainCallback =
  async ({ chain, trustAnchor }) => {
    try {
      const checks = chain.map(requiresCrl);
      await verifyX509Chain(chain, trustAnchor, {
        connectTimeout: 10_000,
        readTimeout: 10_000,
        requireCrl: checks.some(Boolean),
      });
      return true;
    } catch (error) {
      Logger.log(LogLevel.DEBUG, `Trust Anchor candidate rejected: ${error}`);
      return false;
    }
  };

type TrustCallbacks = {
  getX509CertificateMetadata: GetX509CertificateMetadataCallback;
  hash: CallbackContext["hash"];
  verifyJwt: CallbackContext["verifyJwt"];
  verifyX509CertificateChain: VerifyX509CertificateChainCallback;
};

export const trustCallbacks: TrustCallbacks = {
  getX509CertificateMetadata,
  hash: partialCallbacks.hash,
  verifyJwt: partialCallbacks.verifyJwt,
  verifyX509CertificateChain,
};
