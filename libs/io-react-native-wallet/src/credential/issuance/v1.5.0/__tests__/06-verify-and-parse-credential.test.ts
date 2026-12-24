import { decode, verify } from "@pagopa/expo-jwt";

import type { LoTEs } from "../../../../trust/eudi";
import type { Signer } from "../../../../utils/crypto";
import type { IssuerConfig } from "../../api";

import { verifyAndParseCredential } from "../06-verify-and-parse-credential";
import {
  credentialCnfJwk,
  issuerJwk,
  pid1_3,
} from "../../../../sd-jwt/__fixtures__/sd-jwt";
import { EudiTrustError } from "../../../../trust/common/errors";
import { validateAttestationChain } from "../../../../trust/eudi/attestation";
import { getJwkFromCertificateChain } from "../../../../utils/crypto";

const X5C = ["c2lnbmVy", "aW50ZXJtZWRpYXRl"];

// Reuse the disclosures and holder binding with the EUDI PID type. Signature
// verification is mocked below.
const pidParts = pid1_3.split(".");
pidParts[1] = Buffer.from(
  JSON.stringify({
    ...JSON.parse(Buffer.from(pidParts[1] ?? "", "base64url").toString()),
    vct: "urn:eudi:pid:1",
  }),
).toString("base64url");
const eudiPid = pidParts.join(".");

jest.mock("../../../../trust/eudi/attestation", () => ({
  ...jest.requireActual("../../../../trust/eudi/attestation"),
  validateAttestationChain: jest.fn(),
}));

jest.mock("../../../../utils/crypto", () => ({
  ...jest.requireActual("../../../../utils/crypto"),
  getJwkFromCertificateChain: jest
    .fn()
    .mockImplementation(
      async () =>
        jest.requireActual("../../../../sd-jwt/__fixtures__/sd-jwt").issuerJwk,
    ),
}));

jest.mock("@pagopa/expo-jwt", () => ({
  decode: jest.fn().mockReturnValue({}),
  getJwkFromHeader: jest.fn().mockImplementation(
    (_, jwks) => jwks[0], // In the following tests there is always one JWK
  ),
  thumbprint: jest.fn().mockImplementation(async (jwk) => jwk.kid),
  verify: jest.fn().mockReturnValue(true),
}));

describe("verifyAndParseCredential", () => {
  const credentialSigner: Signer = {
    getPublicKey: async () => credentialCnfJwk,
    kind: "LOCAL",
    sign: async () => "",
  };

  const mockIssuerConf: IssuerConfig = {
    authorization_endpoint: "https://issuer.example/authorize",
    credential_configurations_supported: {
      dc_sd_jwt_pid: {
        claims: [
          {
            path: ["iss"],
          },
          {
            path: ["iat"],
          },
          {
            display: [
              { locale: "it-IT", name: "Nome" },
              { locale: "en-US", name: "First Name" },
            ],
            path: ["given_name"],
          },
          {
            display: [
              { locale: "it-IT", name: "Cognome" },
              { locale: "en-US", name: "Family Name" },
            ],
            path: ["family_name"],
          },
          {
            display: [
              { locale: "it-IT", name: "Data di nascita" },
              { locale: "en-US", name: "Date of birth" },
            ],
            path: ["birthdate"],
          },
          {
            display: [
              { locale: "it-IT", name: "Luogo di nascita" },
              { locale: "en-US", name: "Place of birth" },
            ],
            path: ["place_of_birth"],
          },
          {
            display: [
              { locale: "it-IT", name: "Località di nascita" },
              { locale: "en-US", name: "Birth locality" },
            ],
            path: ["place_of_birth", "locality"],
          },
          {
            display: [
              { locale: "it-IT", name: "Paese di nascita" },
              { locale: "en-US", name: "Birth country" },
            ],
            path: ["place_of_birth", "country"],
          },
          {
            display: [
              { locale: "it-IT", name: "Codice Fiscale" },
              { locale: "en-US", name: "Tax id code" },
            ],
            path: ["tax_id_code"],
          },
          {
            display: [
              { locale: "it-IT", name: "Nazionalità" },
              { locale: "en-US", name: "Nationalities" },
            ],
            path: ["nationalities"],
          },
        ],
        display: [],
        format: "dc+sd-jwt",
        scope: "PersonIdentificationData",
        vct: "urn:eudi:pid:1",
      },
    },
    credential_endpoint: "https://issuer.example/credential",
    credential_issuer: "https://issuer.example",
    federation_entity: {},
    keys: [{ ...issuerJwk, kid: "metadata-key" }],
    nonce_endpoint: "https://issuer.example/nonce",
    pushed_authorization_request_endpoint: "https://issuer.example/par",
    token_endpoint: "https://issuer.example/token",
  };

  const lotes = {} as LoTEs;

  beforeEach(() => {
    jest.mocked(decode).mockReturnValue({
      payload: {},
      protectedHeader: { alg: "ES256", x5c: X5C },
    });
    jest.mocked(validateAttestationChain).mockResolvedValue("trust-anchor");
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("should verify the signer against the PID LoTE and parse the PID", async () => {
    const result = await verifyAndParseCredential(
      mockIssuerConf,
      eudiPid,
      "dc_sd_jwt_pid",
      { credentialSigner, lotes },
    );
    expect(validateAttestationChain).toHaveBeenCalledWith(X5C, "pid", lotes);
    // The signature is verified with the signer certificate, not the metadata keys
    expect(getJwkFromCertificateChain).toHaveBeenCalledWith(X5C);
    expect(verify).toHaveBeenCalledWith(
      expect.any(String),
      issuerJwk,
      expect.anything(),
    );
    expect(result).toEqual({
      expiration: new Date(4105033200000),
      issuedAt: new Date(1777026094000),
      parsedCredential: {
        birthdate: {
          name: { "en-US": "Date of birth", "it-IT": "Data di nascita" },
          value: "1989-11-23",
        },
        family_name: {
          name: { "en-US": "Family Name", "it-IT": "Cognome" },
          value: "Polo",
        },
        given_name: {
          name: { "en-US": "First Name", "it-IT": "Nome" },
          value: "Marco",
        },
        nationalities: {
          name: { "en-US": "Nationalities", "it-IT": "Nazionalità" },
          value: ["IT", "PE"],
        },
        place_of_birth: {
          name: { "en-US": "Place of birth", "it-IT": "Luogo di nascita" },
          value: {
            locality: {
              name: {
                "en-US": "Birth locality",
                "it-IT": "Località di nascita",
              },
              value: "ROMA",
            },
          },
        },
        tax_id_code: {
          name: { "en-US": "Tax id code", "it-IT": "Codice Fiscale" },
          value: "TINIT-PLOMRC01P30L736Y",
        },
      },
    });
  });

  it("rejects a signed credential of another type", async () => {
    await expect(
      verifyAndParseCredential(mockIssuerConf, pid1_3, "dc_sd_jwt_pid", {
        credentialSigner,
        lotes,
      }),
    ).rejects.toThrow("does not match the authorized configuration");
  });

  it("does not treat a PuB-EAA LoTE as proof of qualification", async () => {
    const issuer: IssuerConfig = {
      ...mockIssuerConf,
      credential_configurations_supported: {
        eaa: {
          attestationKind: "pub-eaa",
          claims: [],
          display: [],
          format: "dc+sd-jwt",
          scope: "eaa",
          vct: "urn:example:eaa",
        },
      },
    };
    await expect(
      verifyAndParseCredential(issuer, eudiPid, "eaa", {
        credentialSigner,
        lotes,
      }),
    ).rejects.toThrow("Member State Trusted List");
    expect(validateAttestationChain).toHaveBeenCalledWith(
      X5C,
      "pub-eaa",
      lotes,
    );
  });

  it("should throw if the Lists of Trusted Entities are missing", async () => {
    await expect(() =>
      verifyAndParseCredential(mockIssuerConf, pid1_3, "dc_sd_jwt_pid", {
        credentialSigner,
      }),
    ).rejects.toThrow(EudiTrustError);
  });

  it("should throw if no x5c claim is present in the SD-JWT header", async () => {
    jest.mocked(decode).mockReturnValue({
      payload: {},
      protectedHeader: { alg: "ES256" },
    });

    await expect(() =>
      verifyAndParseCredential(mockIssuerConf, pid1_3, "dc_sd_jwt_pid", {
        credentialSigner,
        lotes,
      }),
    ).rejects.toThrow("Missing x509 certificates");
    expect(validateAttestationChain).not.toHaveBeenCalled();
  });

  it("should throw if the signer certificate chain is not trusted", async () => {
    jest
      .mocked(validateAttestationChain)
      .mockRejectedValue(new EudiTrustError("Invalid chain"));

    await expect(() =>
      verifyAndParseCredential(mockIssuerConf, pid1_3, "dc_sd_jwt_pid", {
        credentialSigner,
        lotes,
      }),
    ).rejects.toThrow(EudiTrustError);
  });
});
