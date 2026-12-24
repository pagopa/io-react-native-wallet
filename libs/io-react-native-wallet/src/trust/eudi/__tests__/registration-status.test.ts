import { decode, verify } from "@pagopa/expo-jwt";
import {
  type ParsedLoTE,
  validateCertificateChainAgainstLoTE,
} from "@pagopa/io-wallet-eudi-trust";

import { verifyRegistrationStatus } from "../registration-status";

jest.mock("@pagopa/expo-jwt", () => ({ decode: jest.fn(), verify: jest.fn() }));
jest.mock("@pagopa/io-wallet-eudi-trust", () => ({
  ...jest.requireActual("@pagopa/io-wallet-eudi-trust"),
  validateCertificateChainAgainstLoTE: jest.fn(),
}));
jest.mock("../../../utils/crypto", () => ({
  getJwkFromCertificateChain: async () => ({ kty: "EC" }),
}));

const uri = "https://registrar.example/status";
const provider = (val: string) => ({
  TrustedEntityServices: [
    {
      ServiceInformation: {
        ServiceDigitalIdentity: { X509Certificates: [{ val }] },
        ServiceTypeIdentifier:
          "http://uri.etsi.org/19602/SvcType/WRPRC/Issuance",
      },
    },
  ],
});
const lote = {
  document: { TrustedEntitiesList: [provider("anchor"), provider("other")] },
} as unknown as ParsedLoTE;
const fetchList = async () =>
  new Response("token", {
    headers: { "Content-Type": "application/statuslist+jwt" },
  });
const check = (idx: number, appFetch = fetchList) =>
  verifyRegistrationStatus(
    {
      header: { x5c: ["registration"] },
      trustAnchor: "anchor",
      wrprc: { status: { status_list: { idx, uri } } },
    } as unknown as Parameters<typeof verifyRegistrationStatus>[0],
    lote,
    appFetch,
  );

describe("WRPRC status", () => {
  const protectedHeader = {
    alg: "ES256" as const,
    typ: "statuslist+jwt",
    x5c: ["signer"],
  };
  const payload = {
    iat: 1,
    status_list: { bits: 1, lst: "eJxjAgAAAwAD" },
    sub: uri,
  };
  beforeEach(() => {
    jest.mocked(decode).mockReturnValue({ payload, protectedHeader });
    jest.mocked(verify).mockResolvedValue({ payload, protectedHeader });
    jest
      .mocked(validateCertificateChainAgainstLoTE)
      .mockResolvedValue("status-anchor");
  });

  it("checks the one-bit entry using only the issuing provider's revocation service", async () => {
    await expect(check(0)).resolves.toBeUndefined();
    expect(validateCertificateChainAgainstLoTE).toHaveBeenCalledWith(
      expect.objectContaining({
        lote: { document: { TrustedEntitiesList: [provider("anchor")] } },
        serviceTypeIdentifier:
          "http://uri.etsi.org/19602/SvcType/WRPRC/Revocation",
      }),
    );
    await expect(check(1)).rejects.toThrow("revoked");
    await expect(check(8)).rejects.toThrow();
  });

  it("rejects another list even with a valid signature", async () => {
    jest.mocked(verify).mockResolvedValueOnce({
      payload: { ...payload, sub: `${uri}/other` },
      protectedHeader,
    });
    await expect(check(0)).rejects.toThrow("Invalid");
  });

  it.each([{ exp: 2 }, { iat: Math.ceil(Date.now() / 1000) + 600 }])(
    "rejects expired or future status evidence: %o",
    async (claims) => {
      jest.mocked(verify).mockResolvedValueOnce({
        payload: { ...payload, ...claims },
        protectedHeader,
      });
      await expect(check(0)).rejects.toThrow("Invalid");
    },
  );

  it("rejects an HTML success response from the registration status endpoint", async () => {
    await expect(
      check(
        0,
        async () =>
          new Response("<html/>", {
            headers: { "Content-Type": "text/html" },
          }),
      ),
    ).rejects.toThrow("Invalid WRPRC status list response");
  });
});
