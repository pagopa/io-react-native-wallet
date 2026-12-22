import { verifyRequestObject } from "../05-verify-request-object";
import { InvalidRequestObjectError } from "../../common/errors";

jest.mock("../../../../utils/callbacks", () => ({
  partialCallbacks: {
    // Fixed digest: the x509_hash of any certificate is `x509_hash:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE`
    hash: jest.fn().mockReturnValue(new Uint8Array(32).fill(1)),
    verifyJwt: jest.fn().mockResolvedValue({ verified: true }),
  },
}));

describe("verifyRequestObject", () => {
  const OID_FED_REQUEST_OBJECT =
    "eyJhbGciOiJFUzI1NiIsInR5cCI6Im9hdXRoLWF1dGh6LXJlcStqd3QiLCJraWQiOiIyMDE0ZGJhOC1jMjU2LTRhN2UtYWJjNC1kODcxMGRiNGZjMTciLCJ4NWMiOlsidGVzdC1jZXJ0aWZpY2F0ZSJdLCJ0cnVzdF9jaGFpbiI6WyJ0ZXN0LWVudGl0eS1zdGF0ZW1lbnQiXX0.eyJjbGllbnRfaWQiOiJvcGVuaWRfZmVkZXJhdGlvbjpodHRwczovL3JwLmV4YW1wbGUiLCJkY3FsX3F1ZXJ5Ijp7ImNyZWRlbnRpYWxzIjpbeyJpZCI6Ijk0MmYwZmU2LTIzYWItNDE3My05NzNmLTQ0NTE0NWU1NjM0ZSIsImZvcm1hdCI6ImRjK3NkLWp3dCIsIm1ldGEiOnsidmN0X3ZhbHVlcyI6WyJodHRwczovL3ByZS50YS53YWxsZXQuaXB6cy5pdC92Y3QvdjEuMC4wL3BlcnNvbmlkZW50aWZpY2F0aW9uZGF0YSJdfX1dfSwiaXNzIjoiaHR0cHM6Ly9ycC5leGFtcGxlIiwibm9uY2UiOiIwMjQyZmJjMTJjNWRhNzU4MGU3Yzg4MzQ0YTY0ODFlYjJlMjQ2NTY5YmNkMGI4NmVlZGVmMDJkZTc2YzFjYTAyIiwicmVxdWVzdF91cmlfbWV0aG9kIjoiZ2V0IiwicmVzcG9uc2VfbW9kZSI6ImRpcmVjdF9wb3N0Lmp3dCIsInJlc3BvbnNlX3R5cGUiOiJ2cF90b2tlbiIsInJlc3BvbnNlX3VyaSI6Imh0dHBzOi8vcnAuZXhhbXBsZS9hdXRoL3Jlc3BvbnNlIiwic3RhdGUiOiIxNmYwOGUwNy01YzI4LTQxNmMtYmVkNy0xMDIyZTVmNjk3NjkiLCJpYXQiOjE3NzY0MzU5NDYsImV4cCI6Mjc3NjQzOTU0Nn0.QILtci6g4GsYIKcN06JwYKHWDuvim6RoUEdoqyRmpHqo1TIXuhcSi1QHKsO8bK-PgfMv7mPHetJlFAETRAGiIQ";
  const X509_HASH_REQUEST_OBJECT =
    "eyJhbGciOiJFUzI1NiIsInR5cCI6Im9hdXRoLWF1dGh6LXJlcStqd3QiLCJraWQiOiIyMDE0ZGJhOC1jMjU2LTRhN2UtYWJjNC1kODcxMGRiNGZjMTciLCJ4NWMiOlsidGVzdC1jZXJ0aWZpY2F0ZSJdLCJ0cnVzdF9jaGFpbiI6WyJ0ZXN0LWVudGl0eS1zdGF0ZW1lbnQiXX0.eyJjbGllbnRfaWQiOiJ4NTA5X2hhc2g6QVFFQkFRRUJBUUVCQVFFQkFRRUJBUUVCQVFFQkFRRUJBUUVCQVFFQkFRRSIsImRjcWxfcXVlcnkiOnsiY3JlZGVudGlhbHMiOlt7ImlkIjoiOTQyZjBmZTYtMjNhYi00MTczLTk3M2YtNDQ1MTQ1ZTU2MzRlIiwiZm9ybWF0IjoiZGMrc2Qtand0IiwibWV0YSI6eyJ2Y3RfdmFsdWVzIjpbImh0dHBzOi8vcHJlLnRhLndhbGxldC5pcHpzLml0L3ZjdC92MS4wLjAvcGVyc29uaWRlbnRpZmljYXRpb25kYXRhIl19fV19LCJpc3MiOiJodHRwczovL3JwLmV4YW1wbGUiLCJub25jZSI6IjAyNDJmYmMxMmM1ZGE3NTgwZTdjODgzNDRhNjQ4MWViMmUyNDY1NjliY2QwYjg2ZWVkZWYwMmRlNzZjMWNhMDIiLCJyZXF1ZXN0X3VyaV9tZXRob2QiOiJnZXQiLCJyZXNwb25zZV9tb2RlIjoiZGlyZWN0X3Bvc3Quand0IiwicmVzcG9uc2VfdHlwZSI6InZwX3Rva2VuIiwicmVzcG9uc2VfdXJpIjoiaHR0cHM6Ly9ycC5leGFtcGxlL2F1dGgvcmVzcG9uc2UiLCJzdGF0ZSI6IjE2ZjA4ZTA3LTVjMjgtNDE2Yy1iZWQ3LTEwMjJlNWY2OTc2OSIsImlhdCI6MTc3NjQzNTk0NiwiZXhwIjoyNzc2NDM5NTQ2fQ.mN4AY2gaNTNOojEHkuEeSyXPX77ftB6nA3oj7OnQhcuAz1A_1Vjwu2yZk9OLARK-yS5VSSXd7HR2uVHbfup7yg";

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

  it("should return the Request Object when the client is valid (x509_hash prefix)", async () => {
    const result = await verifyRequestObject(X509_HASH_REQUEST_OBJECT, {
      clientId: "x509_hash:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE",
      state: "abcd",
    });

    expect(result).toEqual({
      requestObject: {
        client_id: "x509_hash:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE",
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
