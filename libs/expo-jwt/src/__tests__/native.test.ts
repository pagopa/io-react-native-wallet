import { requireNativeModule } from "expo";

import { call } from "../utils/native";

describe("call", () => {
  afterEach(() => {
    jest.mocked(requireNativeModule).mockReset();
  });

  it("should call the ExpoJwt native module", async () => {
    const nativeModule = {
      thumbprint: jest.fn().mockResolvedValue("thumbprint"),
    };
    jest.mocked(requireNativeModule).mockReturnValue(nativeModule);

    await expect(
      call((module) => module.thumbprint({ kty: "EC" })),
    ).resolves.toBe("thumbprint");
    expect(requireNativeModule).toHaveBeenCalledWith("ExpoJwt");
    expect(nativeModule.thumbprint).toHaveBeenCalledWith({ kty: "EC" });
  });

  it("should reject when the native module is missing", async () => {
    jest.mocked(requireNativeModule).mockImplementation(() => {
      throw new Error("Cannot find native module 'ExpoJwt'");
    });

    await expect(
      call((module) => module.thumbprint({ kty: "EC" })),
    ).rejects.toThrow("Cannot find native module 'ExpoJwt'");
  });
});
