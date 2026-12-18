import baseConfig from "../../eslint.config.mjs";

export default [
  ...baseConfig,
  {
    // Keep the original ordering of the sources,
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
