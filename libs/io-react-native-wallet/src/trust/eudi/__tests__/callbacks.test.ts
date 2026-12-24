import { verifyCertificateChain } from "@pagopa/io-react-native-crypto";
import { X509 } from "jsrsasign";

import { verifyX509CertificateChain } from "../callbacks";

jest.mock("jsrsasign", () => ({
  ...jest.requireActual("jsrsasign"),
  X509: jest.fn(),
}));

const certificate = (extensions: string[], crl = false) => {
  jest.mocked(X509).mockImplementationOnce(
    () =>
      ({
        getExtCRLDistributionPointsURI: () =>
          crl ? ["http://issuer.example/crl"] : undefined,
        getExtInfo: (oid: string) =>
          extensions.includes(oid) ? { oid } : undefined,
        readCertPEM: jest.fn(),
      }) as unknown as X509,
  );
};

const check = (...chain: [string, ...string[]]) =>
  verifyX509CertificateChain({ chain, now: new Date(), trustAnchor: "anchor" });

describe("EUDI certificate revocation", () => {
  afterEach(() => jest.clearAllMocks());

  it("only exempts certificates with both short-lived certificate extensions", async () => {
    certificate(["2.5.29.56"]);
    await expect(check("leaf")).resolves.toBe(false);
    expect(verifyCertificateChain).not.toHaveBeenCalled();
  });

  it("still validates the exempt leaf and requires CRLs for its intermediate", async () => {
    certificate(["2.5.29.56", "0.4.0.194121.2.1"]);
    certificate([], true);
    await expect(check("leaf", "intermediate")).resolves.toBe(true);
    expect(verifyCertificateChain).toHaveBeenCalledWith(
      ["leaf", "intermediate"],
      "anchor",
      expect.objectContaining({ requireCrl: true }),
    );
  });

  it("allows an exempt leaf without weakening path validation", async () => {
    certificate(["2.5.29.56", "0.4.0.194121.2.1"]);
    await expect(check("leaf")).resolves.toBe(true);
    expect(verifyCertificateChain).toHaveBeenCalledWith(
      ["leaf"],
      "anchor",
      expect.objectContaining({ requireCrl: false }),
    );
  });
});
