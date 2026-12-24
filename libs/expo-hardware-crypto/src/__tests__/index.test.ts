import { requireNativeModule } from "expo";

import {
  deleteKey,
  generate,
  getPublicKeyFixed,
  sign,
  verifyCertificateChain,
} from "..";

jest.mock("expo", () => ({ requireNativeModule: jest.fn() }));

const native = {
  deleteKey: jest.fn(),
  generate: jest.fn(),
  getPublicKeyFixed: jest.fn(),
  sign: jest.fn(),
  verifyCertificateChain: jest.fn(),
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireNativeModule).mockReturnValue(native);
});

describe("Hardware keys", () => {
  it("uses the same tag for generation, strict JWK retrieval, signing and deletion", async () => {
    const tag = "credential-key";
    const jwk = { crv: "P-256", kty: "EC", x: "x", y: "y" };
    native.generate.mockResolvedValue(jwk);
    native.getPublicKeyFixed.mockResolvedValue(jwk);
    native.sign.mockResolvedValue("DER+/==");

    await expect(generate(tag)).resolves.toEqual(jwk);
    await expect(getPublicKeyFixed(tag)).resolves.toEqual(jwk);
    await expect(sign("signing input", tag)).resolves.toBe("DER+/==");
    await deleteKey(tag);

    expect(requireNativeModule).toHaveBeenCalledWith("ExpoHardwareCrypto");
    expect(native.generate).toHaveBeenCalledWith(tag);
    expect(native.getPublicKeyFixed).toHaveBeenCalledWith(tag);
    expect(native.sign).toHaveBeenCalledWith("signing input", tag);
    expect(native.deleteKey).toHaveBeenCalledWith(tag);
  });

  it("propagates a generation failure without replacing the key", async () => {
    const failure = new Error("Key already exists");
    native.generate.mockRejectedValue(failure);
    await expect(generate("existing")).rejects.toBe(failure);
    expect(native.generate).toHaveBeenCalledTimes(1);
    expect(native.deleteKey).not.toHaveBeenCalled();
  });
});

describe("verifyCertificateChain", () => {
  const options = {
    connectTimeout: 1000,
    readTimeout: 2000,
    requireCrl: false,
  };

  it.each([
    ["VALID", "", true],
    ["CERTIFICATE_REVOKED", "Revoked", false],
    ["INVALID_TRUST_ANCHOR", "Untrusted", false],
  ])(
    "maps %s to the wallet's validation result",
    async (validationStatus, errorMessage, isValid) => {
      native.verifyCertificateChain.mockResolvedValue({
        errorMessage,
        validationStatus,
      });
      const chain = ["leaf", "issuer"];
      await expect(
        verifyCertificateChain(chain, "root", options),
      ).resolves.toEqual({
        errorMessage,
        isValid,
        validationStatus,
      });
      expect(native.verifyCertificateChain).toHaveBeenCalledWith(
        chain,
        "root",
        options,
      );
    },
  );

  it("rejects an empty chain before calling native validation", async () => {
    await expect(verifyCertificateChain([], "root", options)).rejects.toThrow(
      "empty",
    );
    expect(native.verifyCertificateChain).not.toHaveBeenCalled();
  });
});
