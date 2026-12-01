/// <reference types="jest" />
/// <reference types="node" />
module.exports = {
  coverageDirectory: "../../coverage/libs/expo-integrity",
  displayName: "@io-app-it-wallet/expo-integrity",
  moduleFileExtensions: ["ts", "js", "mjs", "html", "tsx", "jsx"],
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/test-setup.ts"],
  testPathIgnorePatterns: ["<rootDir>/out-tsc/", "<rootDir>/dist/"],
};
