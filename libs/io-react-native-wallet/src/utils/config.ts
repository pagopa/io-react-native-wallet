import {
  IoWalletSdkConfig,
  ItWalletSpecsVersion,
} from "@pagopa/io-wallet-utils";

/**
 * IO Wallet SDK configuration object for v1.0 specs.
 */
export const sdkConfigV1_0 = new IoWalletSdkConfig({
  itWalletSpecsVersion: ItWalletSpecsVersion.V1_0,
});

/**
 * IO Wallet SDK configuration object for v1.5 specs.
 */
export const sdkConfigV1_5 = new IoWalletSdkConfig({
  itWalletSpecsVersion: ItWalletSpecsVersion.V1_5,
});
