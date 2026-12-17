import baseConfig from "../../eslint.config.mjs";

export default [
  ...baseConfig,
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ["src/utils/jwt.ts", "**/__tests__/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              importNames: ["verify"],
              message:
                "Use `verifyJwt` from `src/utils/jwt.ts`, which applies the default clock tolerance.",
              name: "@pagopa/io-react-native-jwt",
            },
          ],
        },
      ],
    },
  },
];
