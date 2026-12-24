import baseConfig from "../../eslint.config.mjs";

export default [
  ...baseConfig,
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"],
    rules: {
      // Consumers must use the published name instead of monorepo paths or internals
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@pagopa/io-wallet-common/**",
                "**/libs/common",
                "**/libs/common/**",
              ],
              message:
                'Import from "@pagopa/io-wallet-common" to use shared definitions.',
            },
            {
              group: [
                "@pagopa/io-react-native-wallet/**",
                "**/libs/io-react-native-wallet/**",
              ],
              message:
                'Import from "@pagopa/io-react-native-wallet" to use the wallet library.',
            },
            {
              group: ["@pagopa/expo-integrity/**", "**/libs/expo-integrity/**"],
              message:
                'Import from "@pagopa/expo-integrity" to use the integrity module.',
            },
            {
              group: ["@pagopa/expo-jwt/**", "**/libs/expo-jwt/**"],
              message: 'Import from "@pagopa/expo-jwt" to use the JWT module.',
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
