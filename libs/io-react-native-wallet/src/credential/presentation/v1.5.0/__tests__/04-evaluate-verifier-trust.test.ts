import { decode, verify } from "@pagopa/expo-jwt";
import { WRP_ENTITLEMENTS } from "@pagopa/io-wallet-eudi-trust";

import type { LoTEs } from "../../../../trust/eudi";

import { evaluateVerifierTrust } from "../04-evaluate-verifier-trust";
import { EudiTrustError } from "../../../../trust/common/errors";
import { evaluateWrpTrust } from "../../../../trust/eudi/wrp";

jest.mock("@pagopa/expo-jwt", () => ({
  decode: jest.fn(),
  verify: jest.fn(),
}));

jest.mock("../../../../trust/eudi/wrp", () => ({
  ...jest.requireActual("../../../../trust/eudi/wrp"),
  evaluateWrpTrust: jest.fn(),
}));

const RP_IDENTIFIER = "VATIT-12345678901";

const wrpac = {
  publicJwk: { crv: "P-256", kty: "EC", x: "x", y: "y" },
  subject: { organizationIdentifier: RP_IDENTIFIER },
};

const wrprc = {
  credentials: [
    {
      claim: [{ path: ["family_name"] }],
      format: "dc+sd-jwt",
      meta: { vct_values: ["urn:eudi:pid:1"] },
    },
  ],
  entitlements: [WRP_ENTITLEMENTS.SERVICE_PROVIDER],
  name: "Relying Party",
  purpose: [{ lang: "en", value: "Age verification" }],
  srv_description: [[{ lang: "en", value: "Online service" }]],
  sub: RP_IDENTIFIER,
  sub_ln: "Relying Party S.p.A.",
};

const verifierInfo = [
  { data: "wrprc-jwt", format: "registration_cert" },
  { data: { identifier: RP_IDENTIFIER }, format: "registrar_dataset" },
];

const lotes = {} as LoTEs;

const mockRequestObject = (claims: { path: string[] }[]) =>
  jest.mocked(decode).mockReturnValue({
    payload: {
      dcql_query: {
        credentials: [
          {
            claims,
            format: "dc+sd-jwt",
            id: "pid",
            meta: { vct_values: ["urn:eudi:pid:1"] },
          },
        ],
      },
      verifier_info: verifierInfo,
    },
    protectedHeader: { alg: "ES256", x5c: ["wrpac", "ca"] },
  });

describe("evaluateVerifierTrust", () => {
  beforeEach(() => {
    jest.mocked(evaluateWrpTrust).mockResolvedValue({
      wrpac,
      wrpacPath: ["wrpac", "ca", "root"],
      wrprc,
    } as unknown as Awaited<ReturnType<typeof evaluateWrpTrust>>);
    jest.mocked(verify).mockResolvedValue({ payload: {}, protectedHeader: {} });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("returns the trusted Relying Party when the request is within its registered scope", async () => {
    mockRequestObject([{ path: ["family_name"] }]);

    await expect(
      evaluateVerifierTrust("request-object", { lotes }),
    ).resolves.toEqual({
      intermediated: false,
      relyingParty: {
        entitlements: wrprc.entitlements,
        identifier: RP_IDENTIFIER,
        legalName: "Relying Party S.p.A.",
        name: "Relying Party",
        purpose: [{ lang: "en", value: "Age verification" }],
        serviceDescription: [{ lang: "en", value: "Online service" }],
      },
      unregisteredRequests: [],
      wrpacPath: ["wrpac", "ca", "root"],
    });
    expect(evaluateWrpTrust).toHaveBeenCalledWith({
      entitlements: [WRP_ENTITLEMENTS.SERVICE_PROVIDER],
      lotes,
      registrationInfo: verifierInfo,
      x5c: ["wrpac", "ca"],
    });
    expect(verify).toHaveBeenCalledWith("request-object", wrpac.publicJwk, {
      clockTolerance: expect.any(Number),
    });
  });

  it("returns the requested claims outside the registered scope", async () => {
    mockRequestObject([{ path: ["family_name"] }, { path: ["birth_date"] }]);

    const { unregisteredRequests } = await evaluateVerifierTrust(
      "request-object",
      { lotes },
    );

    expect(unregisteredRequests).toEqual([
      {
        credentialQueryId: "pid",
        format: "dc+sd-jwt",
        path: ["birth_date"],
        type: "urn:eudi:pid:1",
      },
    ]);
  });

  it("rejects a Request Object not signed with the access certificate", async () => {
    mockRequestObject([{ path: ["family_name"] }]);
    jest.mocked(verify).mockRejectedValue(new Error("invalid signature"));

    await expect(
      evaluateVerifierTrust("request-object", { lotes }),
    ).rejects.toThrow(EudiTrustError);
  });
});
