import { requireOptionalNativeModule } from "expo";

const loadProxy = () => {
  let proxy: typeof import("../utils/proxy") | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance per test
    proxy = require("../utils/proxy");
  });
  return proxy as typeof import("../utils/proxy");
};

describe("ExpoJwt native module", () => {
  afterEach(() => {
    jest.mocked(requireOptionalNativeModule).mockReset();
  });

  it("should delegate to the ExpoJwt native module when available", async () => {
    const nativeModule = {
      thumbprint: jest.fn().mockResolvedValue("thumbprint"),
      unpackBerEncodedASN1: jest.fn().mockResolvedValue("unpacked"),
    };
    jest.mocked(requireOptionalNativeModule).mockReturnValue(nativeModule);

    const { ExpoJwt } = loadProxy();

    expect(requireOptionalNativeModule).toHaveBeenCalledWith("ExpoJwt");
    await expect(ExpoJwt.unpackBerEncodedASN1("sig", 32)).resolves.toBe(
      "unpacked",
    );
    await expect(ExpoJwt.thumbprint({ kty: "EC" })).resolves.toBe("thumbprint");
  });

  it("should fall back to the JS implementation when the native module is missing", async () => {
    jest.mocked(requireOptionalNativeModule).mockReturnValue(null);

    const { ExpoJwt } = loadProxy();

    await expect(ExpoJwt.unpackBerEncodedASN1("sig", 32)).resolves.toBe("sig");
  });
});
