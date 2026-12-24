import { Trust } from "@pagopa/io-react-native-wallet";

import { getLoTEs } from "../eudiTrust";

jest.mock("@pagopa/io-react-native-wallet", () => ({
  Trust: {
    bootstrapLoTEs: jest.fn(),
    LoTEProfile: {
      EUPIDProvidersList: "pid",
      EUPubEAAProvidersList: "pub",
      EUWalletProvidersList: "wallet",
      EUWRPACProvidersList: "access",
      EUWRPRCProvidersList: "registration",
    },
  },
}));
jest.mock("../fetch", () => jest.fn());

describe("example EUDI trust sources", () => {
  it("never loads the test anchors in production", async () => {
    await expect(getLoTEs("1.5.0", "prod")).rejects.toThrow("PRE only");
    expect(Trust.bootstrapLoTEs).not.toHaveBeenCalled();
    await expect(getLoTEs("1.0.0", "prod")).resolves.toBeUndefined();
  });

  it("retries missing and expired lists but retains fresh lists", async () => {
    const bootstrap = jest.mocked(Trust.bootstrapLoTEs);
    const list = (timestamp: number) =>
      ({
        document: {
          ListAndSchemeInformation: {
            NextUpdate: new Date(timestamp).toISOString(),
          },
        },
      }) as Trust.ParsedLoTE;
    bootstrap
      .mockResolvedValueOnce({
        failures: [],
        lotes: {
          [Trust.LoTEProfile.EUPIDProvidersList]: list(Date.now() + 60000),
          [Trust.LoTEProfile.EUWRPACProvidersList]: list(0),
        },
      })
      .mockResolvedValueOnce({ failures: [], lotes: {} });
    await Promise.all([getLoTEs("1.5.0", "pre"), getLoTEs("1.5.0", "pre")]);
    expect(bootstrap).toHaveBeenCalledTimes(1);
    await getLoTEs("1.5.0", "pre");
    const urls = bootstrap.mock.calls[1]?.[0].loteUrls;
    expect(urls).not.toHaveProperty("pid");
    expect(urls).toHaveProperty("access");
    expect(urls).toHaveProperty("registration");
  });
});
