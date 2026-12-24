import { WRPAC_POLICIES, zWRPAC } from "@pagopa/io-wallet-eudi-trust";
import { hextob64, KEYUTIL, KJUR } from "jsrsasign";

import { getX509CertificateMetadata } from "../callbacks";

const { prvKeyObj, pubKeyObj } = KEYUTIL.generateKeypair("EC", "secp256r1");

const metadata = (names: object[]) => {
  const certificate = new KJUR.asn1.x509.Certificate({
    cakey: prvKeyObj,
    ext: [
      {
        array: [{ policyoid: WRPAC_POLICIES.NCP_LEGAL }],
        extname: "certificatePolicies",
      },
      ...(names.length ? [{ array: names, extname: "subjectAltName" }] : []),
    ],
    issuer: { str: "/C=IT/CN=Issuer" },
    notafter: "300101000000Z",
    notbefore: "260101000000Z",
    sbjpubkey: pubKeyObj,
    serial: { int: 1 },
    sigalg: "SHA256withECDSA",
    subject: {
      str: "/C=IT/O=Example/CN=wallet.example/2.5.4.97=NTRIT-12345678901/emailAddress=subject@wallet.example",
    },
  });
  return getX509CertificateMetadata(hextob64(certificate.getEncodedHex()));
};

const telephone = (oid: string) => ({
  other: { oid, value: { prnstr: { str: "+39 0123456" } } },
});

describe("WRPAC contact information", () => {
  it.each([
    {
      field: "emails",
      name: { rfc822: "help@wallet.example" },
      value: "help@wallet.example",
    },
    {
      field: "phoneNumbers",
      name: telephone("2.5.4.20"),
      value: "+39 0123456",
    },
    {
      field: "uris",
      name: { uri: "https://wallet.example/help" },
      value: "https://wallet.example/help",
    },
  ])(
    "accepts $field as the only SAN contact",
    async ({ field, name, value }) => {
      const result = zWRPAC.parse(await metadata([name]));
      expect(result.subjectAltNames).toHaveProperty(field, [value]);
    },
  );

  it.each([
    { names: [], reason: "a Subject DN email alone" },
    {
      names: [
        { dns: "wallet.example" },
        { uri: "urn:example:wallet" },
        telephone("2.5.4.21"),
      ],
      reason: "unrelated SAN entries",
    },
  ])("rejects $reason", async ({ names }) => {
    const result = await metadata(names);
    expect(() => zWRPAC.parse(result)).toThrow("subjectAltNames must include");
  });
});
