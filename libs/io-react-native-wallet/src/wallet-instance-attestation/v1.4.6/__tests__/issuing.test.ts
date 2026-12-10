import type { Signer } from "../../../utils/crypto";
import type { IntegrityContext } from "../../../utils/integrity";

import {
  WalletProviderResponseError,
  WalletProviderResponseErrorCodes,
} from "../../../utils/errors";
import { getAttestation } from "../issuing";

const integrityContextMock: jest.Mocked<IntegrityContext> = {
  getAttestation: jest.fn(),
  getHardwareKeyTag: jest.fn(),
  getHardwareSignatureWithAuthData: jest.fn(async (_) => ({
    authenticatorData: "mock-auth-data-123",
    signature: "mock-sig-123",
  })),
};

const wiaSigner: Signer = {
  getPublicKey: jest.fn(async () => ({
    crv: "P-256",
    kid: "key-1",
    kty: "EC" as const,
    x: "1",
    y: "2",
  })),
  kind: "LOCAL",
  sign: jest.fn(async (_) => "mock-signature"),
};

const jsonResponse = (body: object, status: number) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

describe("WalletInstanceAttestation v1.4.6 | getAttestation", () => {
  it("should throw WalletInstanceIntegrityFailed when the endpoint returns 409", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ nonce: "mock-nonce" }, 200))
      .mockResolvedValueOnce(jsonResponse({}, 409));

    const error = await getAttestation(
      {
        walletProviderBaseUrl: "https://example.wp",
        walletSolutionId: "walletSol",
        walletSolutionVersion: "1.0.0",
      },
      { appFetch, integrityContext: integrityContextMock, wiaSigner },
    ).catch((e) => e);

    expect(error).toBeInstanceOf(WalletProviderResponseError);
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe(
      WalletProviderResponseErrorCodes.WalletInstanceIntegrityFailed,
    );
  });

  it("should send the signed JWT as a JSON assertion body", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ nonce: "mock-nonce" }, 200))
      .mockResolvedValueOnce(
        jsonResponse({ wallet_instance_attestation: "wia-jwt" }, 200),
      );

    await getAttestation(
      {
        walletProviderBaseUrl: "https://example.wp",
        walletSolutionId: "walletSol",
        walletSolutionVersion: "1.0.0",
      },
      { appFetch, integrityContext: integrityContextMock, wiaSigner },
    );

    const [url, init] = appFetch.mock.lastCall;
    expect(url).toBe("https://example.wp/wallet-instance-attestations");
    expect(init.headers["Content-Type"]).toBe("application/json");

    const { assertion } = JSON.parse(init.body);
    const [header, payload] = assertion
      .split(".")
      .slice(0, 2)
      .map((p: string) => JSON.parse(Buffer.from(p, "base64url").toString()));
    expect(header.typ).toBe("wia-request+jwt");
    expect(payload.nonce).toBe("mock-nonce");
    expect(assertion.endsWith(".mock-signature")).toBe(true);
  });
});
