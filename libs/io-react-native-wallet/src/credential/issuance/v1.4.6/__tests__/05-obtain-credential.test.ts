import { fetchCredentialResponse } from "@pagopa/io-wallet-oid4vci";

import type { Signer } from "../../../../utils/crypto";
import type { IssuerConfig, TokenResponse } from "../../api";

import {
  obtainCredential,
  obtainCredentialsBatch,
  obtainDeferredCredential,
  requestCredentials,
} from "../05-obtain-credential";
import {
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ValidationFailed,
} from "../../../../utils/errors";

jest.mock("@pagopa/io-wallet-oid4vci", () => ({
  ...jest.requireActual("@pagopa/io-wallet-oid4vci"),
  fetchCredentialResponse: jest.fn().mockResolvedValue(Promise.resolve()),
}));

const createMockSigner = (keyTag: string, y: string): jest.Mocked<Signer> => ({
  getPublicKey: jest.fn(async () => ({
    alg: "ES256",
    crv: "P-256",
    kid: keyTag,
    kty: "EC" as const,
    use: "sig",
    x: "1",
    y,
  })),
  kind: "LOCAL",
  sign: jest.fn(async (_) => `mock-signature-${keyTag}`),
});

describe("requestCredentials", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  const mockIssuerConf = {
    credential_endpoint: "https://issuer-example/credential",
    nonce_endpoint: "https://issuer-example/nonce",
  } as IssuerConfig;

  it("calls fetchCredentialResponse with the correct credential request", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-03-23T00:00:00Z"));

    const appFetch = jest.fn();

    appFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ c_nonce: "mock-nonce" }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );

    await requestCredentials({
      accessToken: {} as unknown as Parameters<
        typeof requestCredentials
      >[0]["accessToken"],
      appFetch,
      clientId: "client123",
      credentialIdentifier: "credid-123",
      credentialSigners: [
        createMockSigner("key-1", "1"),
        createMockSigner("key-2", "2"),
      ],
      dPopSigner: createMockSigner("key-3", "3"),
      issuerConf: mockIssuerConf,
      keyAttestationJwt: "mock-key-attestation",
    });

    expect(fetchCredentialResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        credentialRequest: {
          credential_identifier: "credid-123",
          proofs: {
            jwt: [
              "eyJhbGciOiJFUzI1NiIsImp3ayI6eyJhbGciOiJFUzI1NiIsImNydiI6IlAtMjU2Iiwia2lkIjoia2V5LTEiLCJrdHkiOiJFQyIsInVzZSI6InNpZyIsIngiOiIxIiwieSI6IjEifSwia2V5X2F0dGVzdGF0aW9uIjoibW9jay1rZXktYXR0ZXN0YXRpb24iLCJ0eXAiOiJvcGVuaWQ0dmNpLXByb29mK2p3dCJ9.eyJhdWQiOiJodHRwczovL2lzc3Vlci1leGFtcGxlL2NyZWRlbnRpYWwiLCJpYXQiOjE3NzQyMjQwMDAsImlzcyI6ImNsaWVudDEyMyIsIm5vbmNlIjoibW9jay1ub25jZSJ9.mock-signature-key-1",
              "eyJhbGciOiJFUzI1NiIsImp3ayI6eyJhbGciOiJFUzI1NiIsImNydiI6IlAtMjU2Iiwia2lkIjoia2V5LTIiLCJrdHkiOiJFQyIsInVzZSI6InNpZyIsIngiOiIxIiwieSI6IjIifSwia2V5X2F0dGVzdGF0aW9uIjoibW9jay1rZXktYXR0ZXN0YXRpb24iLCJ0eXAiOiJvcGVuaWQ0dmNpLXByb29mK2p3dCJ9.eyJhdWQiOiJodHRwczovL2lzc3Vlci1leGFtcGxlL2NyZWRlbnRpYWwiLCJpYXQiOjE3NzQyMjQwMDAsImlzcyI6ImNsaWVudDEyMyIsIm5vbmNlIjoibW9jay1ub25jZSJ9.mock-signature-key-2",
            ],
          },
        },
      }),
    );
  });
});

const issuerConf = {
  credential_configurations_supported: {
    dc_sd_jwt_mDL: { format: "dc+sd-jwt" },
  },
  credential_endpoint: "https://issuer-example/credential",
  deferred_credential_endpoint: "https://issuer-example/deferred",
  nonce_endpoint: "https://issuer-example/nonce",
} as unknown as IssuerConfig;

const accessToken: TokenResponse = {
  access_token: "mock-access-token",
  authorization_details: [
    {
      credential_configuration_id: "dc_sd_jwt_mDL",
      credential_identifiers: ["mDL-1"],
      type: "openid_credential",
    },
  ],
  token_type: "DPoP",
};

const credentialDefinition = {
  credential_configuration_id: "dc_sd_jwt_mDL",
  credential_identifier: "mDL-1",
};

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

const mockNonceFetch = () =>
  jest.fn().mockResolvedValueOnce(jsonResponse({ c_nonce: "nonce" }, 200));

describe("obtainCredential", () => {
  it("returns the immediate result with the notification ID", async () => {
    jest.mocked(fetchCredentialResponse).mockResolvedValueOnce({
      credentials: [{ credential: "credential-1" }],
      notification_id: "notification-1",
    });

    const result = await obtainCredential(
      issuerConf,
      accessToken,
      "client-id",
      credentialDefinition,
      {
        appFetch: mockNonceFetch(),
        credentialSigner: createMockSigner("key-1", "1"),
        dPopSigner: createMockSigner("dpop", "2"),
        keyAttestation: "mock-key-attestation",
      },
    );

    expect(result).toEqual({
      credentials: [{ credential: "credential-1", format: "dc+sd-jwt" }],
      notificationId: "notification-1",
      type: "immediate",
    });
  });

  it("returns the deferred result when the Credential Issuer responds with a transaction ID", async () => {
    jest.mocked(fetchCredentialResponse).mockResolvedValueOnce({
      interval: 3600,
      transaction_id: "transaction-1",
    });

    const result = await obtainCredential(
      issuerConf,
      accessToken,
      "client-id",
      credentialDefinition,
      {
        appFetch: mockNonceFetch(),
        credentialSigner: createMockSigner("key-1", "1"),
        dPopSigner: createMockSigner("dpop", "2"),
        keyAttestation: "mock-key-attestation",
      },
    );

    expect(result).toEqual({
      interval: 3600,
      transactionId: "transaction-1",
      type: "deferred",
    });
  });
});

describe("obtainCredentialsBatch", () => {
  const batchContext = () => ({
    appFetch: mockNonceFetch(),
    credentialSigners: [
      createMockSigner("key-1", "1"),
      createMockSigner("key-2", "2"),
    ],
    dPopSigner: createMockSigner("dpop", "3"),
    keyAttestation: "mock-key-attestation",
  });

  it("returns the deferred result for the whole batch", async () => {
    jest.mocked(fetchCredentialResponse).mockResolvedValueOnce({
      interval: 60,
      transaction_id: "transaction-1",
    });

    const result = await obtainCredentialsBatch(
      issuerConf,
      accessToken,
      "client-id",
      credentialDefinition,
      batchContext(),
    );

    expect(result).toEqual({
      interval: 60,
      transactionId: "transaction-1",
      type: "deferred",
    });
  });

  it("throws when the batch size does not match", async () => {
    jest.mocked(fetchCredentialResponse).mockResolvedValueOnce({
      credentials: [{ credential: "credential-1" }],
    });

    await expect(
      obtainCredentialsBatch(
        issuerConf,
        accessToken,
        "client-id",
        credentialDefinition,
        batchContext(),
      ),
    ).rejects.toThrow("Batch size mismatch");
  });
});

describe("obtainDeferredCredential", () => {
  const deferredCredential = {
    credential_configuration_id: "dc_sd_jwt_mDL",
    transaction_id: "transaction-1",
  };

  const callDeferred = (appFetch: jest.Mock, conf = issuerConf) =>
    obtainDeferredCredential(conf, accessToken, deferredCredential, {
      appFetch,
      dPopSigner: createMockSigner("dpop", "1"),
    });

  it("returns all the issued credentials when the Credential Issuer responds with 200", async () => {
    const appFetch = jest.fn().mockResolvedValueOnce(
      jsonResponse(
        {
          credentials: [
            { credential: "credential-1" },
            { credential: "credential-2" },
          ],
          notification_id: "notification-1",
        },
        200,
      ),
    );

    await expect(callDeferred(appFetch)).resolves.toEqual({
      credentials: [
        { credential: "credential-1", format: "dc+sd-jwt" },
        { credential: "credential-2", format: "dc+sd-jwt" },
      ],
      notificationId: "notification-1",
      type: "immediate",
    });

    const [url, { body, headers }] = appFetch.mock.lastCall;
    expect(url).toBe("https://issuer-example/deferred");
    expect(JSON.parse(body)).toEqual({ transaction_id: "transaction-1" });
    expect(headers).toEqual(
      expect.objectContaining({
        Authorization: "DPoP mock-access-token",
        DPoP: expect.any(String),
      }),
    );
  });

  it("returns a new deferred result when the Credential Issuer responds with 202", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ interval: 120, transaction_id: "transaction-1" }, 202),
      );

    await expect(callDeferred(appFetch)).resolves.toEqual({
      interval: 120,
      transactionId: "transaction-1",
      type: "deferred",
    });
  });

  it("throws ValidationFailed when the 202 transaction ID does not match the request", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ interval: 120, transaction_id: "other" }, 202),
      );

    await expect(callDeferred(appFetch)).rejects.toBeInstanceOf(
      ValidationFailed,
    );
  });

  it("throws InvalidTransactionId when the transaction ID is invalid", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ error: "invalid_transaction_id" }, 400),
      );

    await expect(callDeferred(appFetch)).rejects.toMatchObject({
      code: IssuerResponseErrorCodes.InvalidTransactionId,
      statusCode: 400,
    });
  });

  it("throws CredentialRequestFailed for other errors", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "invalid_token" }, 401));

    const error = await callDeferred(appFetch).catch((e) => e);
    expect(error).toBeInstanceOf(IssuerResponseError);
    expect(error.code).toBe(IssuerResponseErrorCodes.CredentialRequestFailed);
  });

  it("throws ValidationFailed when the Credential Issuer has no Deferred Endpoint", async () => {
    const appFetch = jest.fn();

    await expect(
      callDeferred(appFetch, {
        ...issuerConf,
        deferred_credential_endpoint: undefined,
      }),
    ).rejects.toBeInstanceOf(ValidationFailed);
    expect(appFetch).not.toHaveBeenCalled();
  });
});
