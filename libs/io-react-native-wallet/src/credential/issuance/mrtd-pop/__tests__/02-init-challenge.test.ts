import type { Signer } from "../../../../utils/crypto";
import type { IssuerConfig } from "../../api/IssuerConfig";

import { createInitChallenge } from "../02-init-challenge";
import { sdkConfigV1_0 } from "../../../../utils/config";
import { IssuerResponseError } from "../../../../utils/errors";

// Provide a deterministic uuid
jest.mock("uuid", () => ({ v4: () => "fixed-jti" }));

// Mock JWT decoder to return a structure compliant with MrtdPoPChallenge
const mockDecodedJwt = {
  payload: {
    aud: "https://issuer.example/credential_issuer",
    challenge: "challenge-value",
    exp: 2222222222,
    htm: "POST",
    htu: "https://issuer.example/mrtd/init",
    iat: 1111111111,
    iss: "https://issuer.example",
    mrtd_pop_nonce: "nonce-value",
  },
  protectedHeader: { alg: "ES256", kid: "kid", typ: "mrtd-ias-pop+jwt" },
};

const mockChallengeJwt =
  "eyJ0eXAiOiJtcnRkLWlhcy1wb3Arand0IiwiYWxnIjoiRVMyNTYiLCJraWQiOiJraWQifQ.eyJpc3MiOiJodHRwczovL2lzc3Vlci5leGFtcGxlIiwiYXVkIjoiaHR0cHM6Ly9pc3N1ZXIuZXhhbXBsZS9jcmVkZW50aWFsX2lzc3VlciIsImlhdCI6MTExMTExMTExMSwiZXhwIjoyMjIyMjIyMjIyLCJjaGFsbGVuZ2UiOiJjaGFsbGVuZ2UtdmFsdWUiLCJtcnRkX3BvcF9ub25jZSI6Im5vbmNlLXZhbHVlIiwiaHR1IjoiaHR0cHM6Ly9pc3N1ZXIuZXhhbXBsZS9tcnRkL2luaXQiLCJodG0iOiJQT1NUIn0.8Gr0wvvmE3lF4sTUT8hj4csZe_tWpbVRqgf4-lwDStm325AtsqYRpgLLb43bKlgUrV4Z9H_mWciu7peW7UVhhg";

jest.mock("@pagopa/expo-jwt", () => ({
  getJwkFromHeader: jest.requireActual("@pagopa/expo-jwt").getJwkFromHeader,
  JWT: jest.fn().mockImplementation(() => {
    const builder: Record<string, jest.Mock> = {
      setPayload: jest.fn(() => builder),
      setProtectedHeader: jest.fn(() => builder),
      sign: jest.fn().mockResolvedValue("signed-wia-pop-token"),
    };
    return builder;
  }),
  verify: jest.fn(),
}));

const issuerConf = {
  credential_issuer: mockDecodedJwt.payload.aud,
  keys: [{ crv: "P-256", kid: "kid", kty: "EC", x: "x", y: "y" }],
} as unknown as IssuerConfig;

const wiaSigner = {
  getPublicKey: jest.fn().mockResolvedValue({
    crv: "P-256",
    kty: "EC",
    x: "x",
    y: "y",
  }),
  kind: "LOCAL",
  sign: jest.fn(),
} as Signer;

const initChallenge = createInitChallenge({ sdkConfig: sdkConfigV1_0 });

describe("initChallenge", () => {
  const mrtd_auth_session = "auth-session-id";
  const mrtd_pop_jwt_nonce = "jwt-nonce-value";
  const walletInstanceAttestation =
    "eyJ0eXAiOiJvYXV0aC1jbGllbnQtYXR0ZXN0YXRpb24rand0IiwieDVjIjpbIiJdLCJhbGciOiJFUzI1NiIsImtpZCI6IjhVa2ZydnR0TGtwQVFPT3A0S1lwYVBzQkxsdmIyaGhBQXlUTEJWTjZOVWMifQ.eyJjbmYiOnsiandrIjp7ImNydiI6IlAtMjU2Iiwia2lkIjoiWnZwNkVCQ01jVEtHT0NlRWhiM0JmU01QSmhfX2JHZ2c1bWVCTzAzbGZWbyIsImt0eSI6IkVDIiwieCI6IndBRzhEdkRQSlBVVmNtNkdfNFRJV2hydjRPOFlrYnFDYWREdnYzTlc2aXMiLCJ5IjoiQTd5Sm1tZzVHNDY3LWJhcmc2LTJxY2FpVGlqUlczekp2c0pQbF9NUzRHUSIsImFsZyI6IkVTMjU2In19LCJpc3MiOiJodHRwczovL21vY2std3AiLCJzdWIiOiJadnA2RUJDTWNUS0dPQ2VFaGIzQmZTTVBKaF9fYkdnZzVtZUJPMDNsZlZvIiwid2FsbGV0X2xpbmsiOiJodHRwczovL2lvYXBwLml0LyIsIndhbGxldF9uYW1lIjoiQXBwIElPIiwiaWF0IjoxNzc4MTM5NDM1LCJleHAiOjE5NzgxNDMwMzV9.mg_8iFVhCV4xFngIbrglHrff2X9MkKjXwKWh3_Un8ypNSv0cbJ_YL5IoRWwXkBdD226xZWFxgYWXpfn6ZECTLw";
  const initUrl = mockDecodedJwt.payload.htu;

  it("initializes the challenge and returns the decoded payload", async () => {
    const appFetch = jest.fn().mockResolvedValue(
      new Response(mockChallengeJwt, {
        headers: { "content-type": "text/plain" },
        status: 202,
      }),
    );

    const result = await initChallenge(
      issuerConf,
      initUrl,
      mrtd_auth_session,
      mrtd_pop_jwt_nonce,
      { appFetch, walletInstanceAttestation, wiaSigner },
    );

    // Returned payload matches mocked decoded JWT payload
    expect(result).toEqual({
      challenge: mockDecodedJwt.payload.challenge,
      mrtd_pop_nonce: mockDecodedJwt.payload.mrtd_pop_nonce,
      pop_verify_endpoint: mockDecodedJwt.payload.htu,
    });

    // Ensure fetch is called with correct arguments
    expect(appFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, options] = appFetch.mock.calls[0];
    expect(calledUrl).toBe(initUrl);
    expect(options.method).toBe("POST");
    expect(options.headers["OAuth-Client-Attestation"]).toBe(
      walletInstanceAttestation,
    );
    expect(options.headers["OAuth-Client-Attestation-PoP"]).toBe(
      "signed-wia-pop-token",
    );
    expect(options.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(options.body)).toEqual({
      mrtd_auth_session,
      mrtd_pop_jwt_nonce,
    });
  });

  it("rejects a matching kid on the wrong curve for the ES256 response", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValue(new Response(mockChallengeJwt, { status: 202 }));
    const keys = issuerConf.keys.map((key) => ({ ...key, crv: "P-384" }));

    await expect(
      initChallenge(
        { ...issuerConf, keys },
        initUrl,
        mrtd_auth_session,
        mrtd_pop_jwt_nonce,
        { appFetch, walletInstanceAttestation, wiaSigner },
      ),
    ).rejects.toThrow("Error verifying MRTD PoP init response JWT");
  });

  it("throws IssuerResponseError when status code is not 202", async () => {
    const appFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "bad_request" }), {
        headers: { "content-type": "application/json" },
        status: 400,
      }),
    );

    const promise = initChallenge(
      issuerConf,
      initUrl,
      mrtd_auth_session,
      mrtd_pop_jwt_nonce,
      { appFetch, walletInstanceAttestation, wiaSigner },
    );

    await expect(promise).rejects.toBeInstanceOf(IssuerResponseError);
    await expect(promise).rejects.toMatchObject({ statusCode: 400 });
  });

  it("uses provided appFetch implementation", async () => {
    const customFetch = jest
      .fn()
      .mockResolvedValue(new Response(mockChallengeJwt, { status: 202 }));

    await initChallenge(
      issuerConf,
      initUrl,
      mrtd_auth_session,
      mrtd_pop_jwt_nonce,
      { appFetch: customFetch, walletInstanceAttestation, wiaSigner },
    );

    expect(customFetch).toHaveBeenCalledWith(
      initUrl,
      expect.objectContaining({
        body: JSON.stringify({
          mrtd_auth_session,
          mrtd_pop_jwt_nonce,
        }),
        method: "POST",
      }),
    );
  });
});
