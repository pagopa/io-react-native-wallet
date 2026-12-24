import {
  LoTEProfile,
  type ParsedLoTE,
  validateWRPAC,
  validateWRPRC,
  WRP_ENTITLEMENTS,
} from "@pagopa/io-wallet-eudi-trust";

import type { LoTEs } from "../lote";

import { EudiTrustError } from "../../common/errors";
import { verifyRegistrationStatus } from "../registration-status";
import { evaluateWrpTrust } from "../wrp";

jest.mock("../registration-status");
jest.mock("@pagopa/io-wallet-eudi-trust", () => ({
  ...jest.requireActual("@pagopa/io-wallet-eudi-trust"),
  validateWRPAC: jest.fn(),
  validateWRPRC: jest.fn(),
}));

const IDENTIFIER = "VATIT-12345678901";

const wrpac = {
  publicJwk: { crv: "P-256", kty: "EC", x: "x", y: "y" },
  subject: { organizationIdentifier: IDENTIFIER },
};

const wrprc = {
  entitlements: [WRP_ENTITLEMENTS.SERVICE_PROVIDER],
  name: "Relying Party",
  sub: IDENTIFIER,
  sub_ln: "Relying Party S.p.A.",
};

const lotes: LoTEs = {
  [LoTEProfile.EUWRPACProvidersList]: {} as ParsedLoTE,
  [LoTEProfile.EUWRPRCProvidersList]: {} as ParsedLoTE,
};

const registrationCert = { data: "wrprc-jwt", format: "registration_cert" };
const registrarDataset = {
  data: { identifier: IDENTIFIER },
  format: "registrar_dataset",
};
const registrationInfo = [registrationCert, registrarDataset];

const params = {
  entitlements: [WRP_ENTITLEMENTS.SERVICE_PROVIDER] as [
    typeof WRP_ENTITLEMENTS.SERVICE_PROVIDER,
  ],
  lotes,
  registrationInfo,
  x5c: ["wrpac", "ca"],
};

describe("evaluateWrpTrust", () => {
  beforeEach(() => {
    jest.mocked(verifyRegistrationStatus).mockResolvedValue(undefined);
    jest.mocked(validateWRPAC).mockResolvedValue({
      trustAnchor: "ta",
      wrpac,
    } as unknown as Awaited<ReturnType<typeof validateWRPAC>>);
    jest.mocked(validateWRPRC).mockResolvedValue({
      trustAnchor: "ta",
      wrprc,
    } as unknown as Awaited<ReturnType<typeof validateWRPRC>>);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("returns the validated access and registration certificates", async () => {
    await expect(evaluateWrpTrust(params)).resolves.toEqual({
      wrpac,
      wrpacPath: ["wrpac", "ca", "ta"],
      wrprc,
    });
    expect(validateWRPAC).toHaveBeenCalledWith(
      expect.objectContaining({ wrpacChain: ["wrpac", "ca"] }),
    );
    expect(validateWRPRC).toHaveBeenCalledWith(
      expect.objectContaining({ wrprcJwt: "wrprc-jwt" }),
    );
  });

  it("rejects the interaction if registration status cannot be verified", async () => {
    jest
      .mocked(verifyRegistrationStatus)
      .mockRejectedValueOnce(new Error("offline"));
    await expect(evaluateWrpTrust(params)).rejects.toThrow(
      "Registration Certificate status",
    );
  });

  it("requires the WRPAC and WRPRC Lists of Trusted Entities", async () => {
    await expect(
      evaluateWrpTrust({
        ...params,
        lotes: { [LoTEProfile.EUWRPACProvidersList]: {} as ParsedLoTE },
      }),
    ).rejects.toThrow(EudiTrustError);
  });

  it("rejects an untrusted access certificate", async () => {
    jest.mocked(validateWRPAC).mockRejectedValue(new Error("untrusted"));

    await expect(evaluateWrpTrust(params)).rejects.toThrow(
      "Invalid Wallet-Relying Party Access Certificate",
    );
    expect(validateWRPRC).not.toHaveBeenCalled();
  });

  it("requires the registration certificate", async () => {
    await expect(
      evaluateWrpTrust({
        ...params,
        registrationInfo: [registrarDataset],
      }),
    ).rejects.toThrow(
      "Missing the Wallet-Relying Party Registration Certificate",
    );
  });

  it("requires the registrar dataset to identify the registered entity", async () => {
    await expect(
      evaluateWrpTrust({ ...params, registrationInfo: [registrationCert] }),
    ).rejects.toThrow("Missing the Wallet-Relying Party registrar dataset");

    await expect(
      evaluateWrpTrust({
        ...params,
        registrationInfo: [
          registrationCert,
          {
            data: { identifier: "VATIT-00000000000" },
            format: "registrar_dataset",
          },
        ],
      }),
    ).rejects.toThrow(
      "The registrar dataset does not identify the Wallet-Relying Party",
    );
  });

  it("rejects a Wallet-Relying Party without the expected entitlement", async () => {
    await expect(
      evaluateWrpTrust({
        ...params,
        entitlements: [WRP_ENTITLEMENTS.PID_PROVIDER],
      }),
    ).rejects.toThrow("The Wallet-Relying Party is not authorized");
  });
});
