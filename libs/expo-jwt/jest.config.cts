/// <reference types="jest" />
/// <reference types="node" />
module.exports = {
  coverageDirectory: "../../coverage/libs/expo-jwt",
  displayName: "@pagopa/expo-jwt",
  moduleFileExtensions: ["ts", "js", "mjs", "html", "tsx", "jsx"],
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/test-setup.ts"],
  testPathIgnorePatterns: ["<rootDir>/out-tsc/", "<rootDir>/dist/"],
};
