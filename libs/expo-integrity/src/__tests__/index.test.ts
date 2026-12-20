import { requireNativeModule } from "expo";
import { Platform } from "react-native";

import {
  generateHardwareKey,
  generateHardwareSignatureWithAssertion,
  getAttestation,
  getAttestationAssertion,
  getHardwareAttestationCapabilities,
  type HardwareAttestationCapabilities,
  isAttestationServiceAvailable,
  isIntegrityError,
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

const capabilities: HardwareAttestationCapabilities = {
  firstApiLevel: 33,
  hasAttestKey: true,
  hasStrongBox: true,
  isHardwareAttestationSupported: true,
  isPlayServicesAvailable: false,
  sdkInt: 36,
};

const nativeModule = {
  generateHardwareKey: jest.fn().mockResolvedValue("hardware-key"),
  generateHardwareSignatureWithAssertion: jest
    .fn()
    .mockResolvedValue("signature"),
  getAttestation: jest.fn().mockResolvedValue("attestation"),
  getAttestationAssertion: jest.fn().mockResolvedValue("attestation-assertion"),
  getHardwareAttestationCapabilities: jest.fn().mockResolvedValue(capabilities),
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
  it("recognizes errors rejected by the module", () => {
    expect(
      isIntegrityError(
        Object.assign(new Error("Key generation failed"), {
          code: "GENERATION_KEY_FAILED",
        }),
      ),
    ).toBe(true);
    expect(isIntegrityError(new Error("unexpected failure"))).toBe(false);
    expect(
      isIntegrityError({ code: "NOT_AN_INTEGRITY_ERROR", message: "failure" }),
    ).toBe(false);
    expect(
      isIntegrityError({
        code: "GENERATION_KEY_FAILED",
        message: "Key generation failed",
      }),
    ).toBe(false);
  });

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

  it("returns the hardware attestation capabilities on Android", async () => {
    setPlatform("android");

    await expect(getHardwareAttestationCapabilities()).resolves.toEqual(
      capabilities,
    );

    expect(
      nativeModule.getHardwareAttestationCapabilities,
    ).toHaveBeenCalledWith();
  });

  it("passes the useAttestKey option to the Android attestation", async () => {
    setPlatform("android");

    await getAttestation("challenge", "key-tag", { useAttestKey: true });
    await getAttestation("challenge", "key-tag", {});

    expect(nativeModule.getAttestation).toHaveBeenNthCalledWith(
      1,
      "challenge",
      "key-tag",
      true,
    );
    expect(nativeModule.getAttestation).toHaveBeenNthCalledWith(
      2,
      "challenge",
      "key-tag",
      false,
    );
  });

  it("ignores the attestation options on iOS", async () => {
    await getAttestation("challenge", "key-tag", { useAttestKey: true });

    expect(nativeModule.getAttestation).toHaveBeenCalledWith(
      "challenge",
      "key-tag",
    );
  });

  it("generates a fresh key attestation on Android", async () => {
    setPlatform("android");

    await expect(
      getAttestationAssertion("client-data-hash", "key-tag"),
    ).resolves.toBe("attestation-assertion");
    await getAttestationAssertion("client-data-hash");

    expect(nativeModule.getAttestationAssertion).toHaveBeenNthCalledWith(
      1,
      "client-data-hash",
      "key-tag",
    );
    expect(nativeModule.getAttestationAssertion).toHaveBeenNthCalledWith(
      2,
      "client-data-hash",
      null,
    );
  });

  it("preserves the native rejection of the fresh key attestation", async () => {
    setPlatform("android");
    const rejection = Object.assign(
      new Error("Hardware key attestation is not supported"),
      { code: "HARDWARE_ATTESTATION_NOT_SUPPORTED" },
    );
    nativeModule.getAttestationAssertion.mockRejectedValueOnce(rejection);

    const error = await getAttestationAssertion("client-data-hash").catch(
      (reason: unknown) => reason,
    );

    expect(error).toBe(rejection);
    expect(isIntegrityError(error)).toBe(true);
    expect(
      isIntegrityError(
        Object.assign(new Error("Attestation failed"), {
          code: "ATTESTATION_ASSERTION_FAILED",
        }),
      ),
    ).toBe(true);
  });

  it("rejects the hardware attestation functions on iOS", async () => {
    await expect(getHardwareAttestationCapabilities()).rejects.toMatchObject({
      code: "PLATFORM_NOT_SUPPORTED",
      message: "The function is not available on ios, only on android",
    });
    await expect(
      getAttestationAssertion("client-data-hash", "key-tag"),
    ).rejects.toMatchObject({ code: "PLATFORM_NOT_SUPPORTED" });

    expect(requireNativeModule).not.toHaveBeenCalled();
  });

  it("passes null when no request hash is provided", async () => {
    setPlatform("android");

    await requestIntegrityToken();

    expect(nativeModule.requestIntegrityToken).toHaveBeenCalledWith(null);
  });

  it("preserves the native integrity rejection", async () => {
    const rejection = Object.assign(new Error("Key generation failed"), {
      code: "GENERATION_KEY_FAILED",
    });
    nativeModule.generateHardwareKey.mockRejectedValue(rejection);

    await expect(generateHardwareKey()).rejects.toBe(rejection);
  });

  it("rejects with an Error when the platform is unsupported", async () => {
    setPlatform("android");

    const error = await generateHardwareKey().catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: "PLATFORM_NOT_SUPPORTED",
      message: "The function is not available on android, only on ios",
    });
    expect(isIntegrityError(error)).toBe(true);
    expect(requireNativeModule).not.toHaveBeenCalled();
  });

  it("preserves rejections that do not contain a native error code", async () => {
    const rejection = new Error("unexpected native failure");
    nativeModule.generateHardwareKey.mockRejectedValue(rejection);

    await expect(generateHardwareKey()).rejects.toBe(rejection);
  });
});
