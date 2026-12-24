import { verifyRequestObject } from "../05-verify-request-object";
import { partialCallbacks } from "../../../../utils/callbacks";
import { InvalidRequestObjectError } from "../../common/errors";

// Base64url of the 32 bytes returned by the mocked hash callback
const X509_HASH = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE";

jest.mock("@pagopa/io-wallet-oid4vp", () => ({
  ...jest.requireActual("@pagopa/io-wallet-oid4vp"),
  createX509HashClientId: jest
    .fn()
    .mockResolvedValue("x509_hash:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE"),
}));

jest.mock("../../../../utils/callbacks", () => ({
  partialCallbacks: {
    getX509CertificateMetadata: jest
      .fn()
      .mockReturnValue({ sanDnsNames: ["rp.example"] }),
    hash: jest.fn().mockResolvedValue(new Uint8Array(32).fill(1)),
    verifyJwt: jest.fn().mockResolvedValue({ verified: true }),
  },
}));

const encodeJwt = (header: object, payload: object) =>
  [header, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .concat("signature")
    .join(".");

describe("verifyRequestObject", () => {
  const OID_FED_REQUEST_OBJECT =
    "eyJhbGciOiJFUzI1NiIsInR5cCI6Im9hdXRoLWF1dGh6LXJlcStqd3QiLCJraWQiOiIyMDE0ZGJhOC1jMjU2LTRhN2UtYWJjNC1kODcxMGRiNGZjMTciLCJ4NWMiOlsidGVzdC1jZXJ0aWZpY2F0ZSJdLCJ0cnVzdF9jaGFpbiI6WyJ0ZXN0LWVudGl0eS1zdGF0ZW1lbnQiXX0.eyJjbGllbnRfaWQiOiJvcGVuaWRfZmVkZXJhdGlvbjpodHRwczovL3JwLmV4YW1wbGUiLCJkY3FsX3F1ZXJ5Ijp7ImNyZWRlbnRpYWxzIjpbeyJpZCI6Ijk0MmYwZmU2LTIzYWItNDE3My05NzNmLTQ0NTE0NWU1NjM0ZSIsImZvcm1hdCI6ImRjK3NkLWp3dCIsIm1ldGEiOnsidmN0X3ZhbHVlcyI6WyJodHRwczovL3ByZS50YS53YWxsZXQuaXB6cy5pdC92Y3QvdjEuMC4wL3BlcnNvbmlkZW50aWZpY2F0aW9uZGF0YSJdfX1dfSwiaXNzIjoiaHR0cHM6Ly9ycC5leGFtcGxlIiwibm9uY2UiOiIwMjQyZmJjMTJjNWRhNzU4MGU3Yzg4MzQ0YTY0ODFlYjJlMjQ2NTY5YmNkMGI4NmVlZGVmMDJkZTc2YzFjYTAyIiwicmVxdWVzdF91cmlfbWV0aG9kIjoiZ2V0IiwicmVzcG9uc2VfbW9kZSI6ImRpcmVjdF9wb3N0Lmp3dCIsInJlc3BvbnNlX3R5cGUiOiJ2cF90b2tlbiIsInJlc3BvbnNlX3VyaSI6Imh0dHBzOi8vcnAuZXhhbXBsZS9hdXRoL3Jlc3BvbnNlIiwic3RhdGUiOiIxNmYwOGUwNy01YzI4LTQxNmMtYmVkNy0xMDIyZTVmNjk3NjkiLCJpYXQiOjE3NzY0MzU5NDYsImV4cCI6Mjc3NjQzOTU0Nn0.QILtci6g4GsYIKcN06JwYKHWDuvim6RoUEdoqyRmpHqo1TIXuhcSi1QHKsO8bK-PgfMv7mPHetJlFAETRAGiIQ";
  const X509_HASH_REQUEST_OBJECT = encodeJwt(
    {
      alg: "ES256",
      typ: "oauth-authz-req+jwt",
      x5c: ["dGVzdC1jZXJ0aWZpY2F0ZQ"],
    },
    {
      client_id: `x509_hash:${X509_HASH}`,
      dcql_query: {
        credentials: [
          {
            format: "dc+sd-jwt",
            id: "pid",
            meta: { vct_values: ["urn:eudi:pid:1"] },
          },
        ],
      },
      exp: 2776439546,
      iat: 1776435946,
      iss: "https://rp.example",
      nonce: "0242fbc12c5da7580e7c88344a6481eb",
      response_mode: "direct_post.jwt",
      response_type: "vp_token",
      response_uri: "https://rp.example/auth/response",
      state: "16f08e07-5c28-416c-bed7-1022e5f69769",
      verifier_info: [{ data: "wrprc-jwt", format: "registration_cert" }],
    },
  );

  const CLIENT_ID_ERROR = new InvalidRequestObjectError(
    "Client ID does not match Request Object or Entity Configuration",
  );

  it("should throw error when the client ID does not match the Request Object or Entity Configuration (openid_federation prefix)", async () => {
    await expect(() =>
      verifyRequestObject(OID_FED_REQUEST_OBJECT, {
        clientId: "openid_federation:https://wrong-rp.example",
        rpConf: {
          federation_entity: {},
          jwks: { keys: [] },
          subject: "https://wrong-rp-2.example",
        },
        state: "abcd",
      }),
    ).rejects.toThrow(CLIENT_ID_ERROR);
  });

  it("should throw error when the client ID does not match the Request Object or Entity Configuration (no prefix)", async () => {
    await expect(() =>
      verifyRequestObject(OID_FED_REQUEST_OBJECT, {
        clientId: "https://wrong-rp.example",
        rpConf: {
          federation_entity: {},
          jwks: { keys: [] },
          subject: "https://wrong-rp-2.example",
        },
        state: "abcd",
      }),
    ).rejects.toThrow(CLIENT_ID_ERROR);
  });

  it("should throw error when the x509 hash does not match the hash of the x5c leaf certificate", async () => {
    await expect(() =>
      verifyRequestObject(X509_HASH_REQUEST_OBJECT, {
        clientId: "x509_hash:wrong_hash",
        state: "abcd",
      }),
    ).rejects.toThrow(
      new InvalidRequestObjectError(
        "x509_hash does not match the hash of the x5c leaf certificate",
      ),
    );
  });

  it("rejects a response endpoint not covered by the WRPAC", async () => {
    jest
      .mocked(partialCallbacks.getX509CertificateMetadata)
      .mockReturnValueOnce({ sanDnsNames: ["other.example"], sanUriNames: [] });
    await expect(
      verifyRequestObject(X509_HASH_REQUEST_OBJECT, {
        clientId: `x509_hash:${X509_HASH}`,
      }),
    ).rejects.toThrow();
  });

  it("should return the Request Object when the client is valid (x509_hash prefix)", async () => {
    const result = await verifyRequestObject(X509_HASH_REQUEST_OBJECT, {
      clientId: `x509_hash:${X509_HASH}`,
      state: "abcd",
    });

    expect(result).toEqual({
      requestObject: {
        client_id: `x509_hash:${X509_HASH}`,
        client_metadata: undefined,
        dcql_query: {
          credentials: [
            {
              format: "dc+sd-jwt",
              id: "pid",
              meta: { vct_values: ["urn:eudi:pid:1"] },
            },
          ],
        },
        iss: "https://rp.example",
        nonce: "0242fbc12c5da7580e7c88344a6481eb",
        response_mode: "direct_post.jwt",
        response_type: "vp_token",
        response_uri: "https://rp.example/auth/response",
        state: "16f08e07-5c28-416c-bed7-1022e5f69769",
        verifier_info: [{ data: "wrprc-jwt", format: "registration_cert" }],
        x5c: ["dGVzdC1jZXJ0aWZpY2F0ZQ"],
      },
    });
  });

  it("should return the Request Object when the client is valid (openid_federation prefix)", async () => {
    const result = await verifyRequestObject(OID_FED_REQUEST_OBJECT, {
      clientId: "openid_federation:https://rp.example",
      rpConf: {
        federation_entity: {},
        jwks: { keys: [] },
        subject: "https://rp.example",
      },
      state: "abcd",
    });

    expect(result).toEqual({
      requestObject: {
        client_id: "openid_federation:https://rp.example",
        client_metadata: undefined,
        dcql_query: {
          credentials: [
            {
              format: "dc+sd-jwt",
              id: "942f0fe6-23ab-4173-973f-445145e5634e",
              meta: {
                vct_values: [
                  "https://pre.ta.wallet.ipzs.it/vct/v1.0.0/personidentificationdata",
                ],
              },
            },
          ],
        },
        iss: "https://rp.example",
        nonce:
          "0242fbc12c5da7580e7c88344a6481eb2e246569bcd0b86eedef02de76c1ca02",
        response_mode: "direct_post.jwt",
        response_type: "vp_token",
        response_uri: "https://rp.example/auth/response",
        state: "16f08e07-5c28-416c-bed7-1022e5f69769",
        trust_chain: ["test-entity-statement"],
        x5c: ["test-certificate"],
      },
    });
  });
});
