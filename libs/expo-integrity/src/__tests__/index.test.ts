import { requireNativeModule } from "expo";
import { Platform } from "react-native";

import {
  generateHardwareKey,
  generateHardwareSignatureWithAssertion,
  getAttestation,
  isAttestationServiceAvailable,
  isPlayServicesAvailable,
  prepareIntegrityToken,
  requestIntegrityToken,
} from "..";

jest.mock("expo", () => ({
  requireNativeModule: jest.fn(),
}));

jest.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

const nativeModule = {
  generateHardwareKey: jest.fn().mockResolvedValue("hardware-key"),
  generateHardwareSignatureWithAssertion: jest
    .fn()
    .mockResolvedValue("signature"),
  getAttestation: jest.fn().mockResolvedValue("attestation"),
  isAttestationServiceAvailable: jest.fn().mockResolvedValue(true),
  isPlayServicesAvailable: jest.fn().mockResolvedValue(true),
  prepareIntegrityToken: jest.fn().mockResolvedValue(undefined),
  requestIntegrityToken: jest.fn().mockResolvedValue("integrity-token"),
};

const setPlatform = (platform: string) => {
  Object.defineProperty(Platform, "OS", {
    configurable: true,
    value: platform,
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  setPlatform("ios");
  jest.mocked(requireNativeModule).mockReturnValue(nativeModule);
});

describe("Expo integrity module", () => {
  it("calls the iOS native functions", async () => {
    await expect(isAttestationServiceAvailable()).resolves.toBe(true);
    await expect(generateHardwareKey()).resolves.toBe("hardware-key");
    await expect(
      generateHardwareSignatureWithAssertion("client-data", "key-tag"),
    ).resolves.toBe("signature");
    await expect(getAttestation("challenge", "key-tag")).resolves.toBe(
      "attestation",
    );

    expect(nativeModule.isAttestationServiceAvailable).toHaveBeenCalledWith();
    expect(nativeModule.generateHardwareKey).toHaveBeenCalledWith();
    expect(
      nativeModule.generateHardwareSignatureWithAssertion,
    ).toHaveBeenCalledWith("client-data", "key-tag");
    expect(nativeModule.getAttestation).toHaveBeenCalledWith(
      "challenge",
      "key-tag",
    );
  });

  it("calls the Android native functions", async () => {
    setPlatform("android");

    await expect(isPlayServicesAvailable()).resolves.toBe(true);
    await expect(prepareIntegrityToken("12345")).resolves.toBeUndefined();
    await expect(requestIntegrityToken("request-hash")).resolves.toBe(
      "integrity-token",
    );
    await expect(getAttestation("challenge", "key-tag")).resolves.toBe(
      "attestation",
    );

    expect(nativeModule.isPlayServicesAvailable).toHaveBeenCalledWith();
    expect(nativeModule.prepareIntegrityToken).toHaveBeenCalledWith("12345");
    expect(nativeModule.requestIntegrityToken).toHaveBeenCalledWith(
      "request-hash",
    );
    expect(nativeModule.getAttestation).toHaveBeenCalledWith(
      "challenge",
      "key-tag",
    );
  });

  it("passes null when no request hash is provided", async () => {
    setPlatform("android");

    await requestIntegrityToken();

    expect(nativeModule.requestIntegrityToken).toHaveBeenCalledWith(null);
  });

  it("rejects with an Error carrying the native integrity code and details", async () => {
    nativeModule.generateHardwareKey.mockRejectedValue({
      code: "GENERATION_KEY_FAILED",
      message: "Key generation failed",
    });

    const error = await generateHardwareKey().catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: "GENERATION_KEY_FAILED",
      message: "GENERATION_KEY_FAILED",
      userInfo: { error: "Key generation failed" },
    });
  });

  it("rejects with an Error when the platform is unsupported", async () => {
    setPlatform("android");

    const error = await generateHardwareKey().catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: "PLATFORM_NOT_SUPPORTED",
      message: "PLATFORM_NOT_SUPPORTED",
      userInfo: {},
    });
    expect(requireNativeModule).not.toHaveBeenCalled();
  });

  it("preserves rejections that do not contain a native error code", async () => {
    const rejection = new Error("unexpected native failure");
    nativeModule.generateHardwareKey.mockRejectedValue(rejection);

    await expect(generateHardwareKey()).rejects.toBe(rejection);
  });
});
