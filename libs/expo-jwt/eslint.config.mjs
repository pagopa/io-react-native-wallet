import baseConfig from "../../eslint.config.mjs";

export default [
  ...baseConfig,
  {
    // Sources are ported from io-react-native-jwt: keep their original ordering,
    // as object key order affects the serialized JWTs.
    files: ["**/*.ts"],
    rules: Object.fromEntries(
      baseConfig
        .flatMap((config) => Object.keys(config.rules ?? {}))
        .filter((rule) => rule.startsWith("perfectionist/"))
        .map((rule) => [rule, "off"]),
    ),
  },
];
