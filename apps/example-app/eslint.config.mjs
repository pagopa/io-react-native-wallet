import baseConfig from "../../eslint.config.mjs";

export default [
  ...baseConfig,
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"],
    rules: {
      // Consumers must use the workspace alias instead of the published name, monorepo paths or internals
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@pagopa/io-react-native-wallet",
                "@pagopa/io-react-native-wallet/**",
                "**/libs/io-react-native-wallet/**",
                "@io-app-wallet/io-react-native-wallet/**",
              ],
              message:
                'Import from "@io-app-wallet/io-react-native-wallet" to use the wallet library.',
            },
            {
              group: [
                "@pagopa/expo-integrity",
                "@pagopa/expo-integrity/**",
                "**/libs/expo-integrity/**",
                "@io-app-wallet/expo-integrity/**",
              ],
              message:
                'Import from "@io-app-wallet/expo-integrity" to use the integrity module.',
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [".expo", "web-build", "cache", "dist", "**/out-tsc"],
  },
];
