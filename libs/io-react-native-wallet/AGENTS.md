# IO React Native Wallet

TypeScript library implementing the EUDI Wallet / IT-Wallet specifications for React Native. Provides data structures, helpers and API for credential issuance, presentation, and wallet lifecycle management.

Part of an Nx + pnpm monorepo: this library lives in `libs/io-react-native-wallet`, the example app in `apps/example-app`.

**Package manager:** `pnpm` via Corepack (not npm/yarn). Node version from the root `.node-version`.

## Documentation

- [Commands](docs/agents/commands.md) - Build, test, lint, generate
- [Architecture](docs/agents/architecture.md) - SDK structure, versioning, module layout
- [Conventions](docs/agents/conventions.md) - TypeScript patterns, error handling, signers
- [Testing](docs/agents/testing.md) - Test commands and structure

## Plan Mode

- Make the plan extremely concise. Sacrifice grammar for the sake of concision.
- At the end of each plan, give me a list of unresolved questions to answer, if any.
- Keep asking me questions until you have at least 90% understanding of the plan

## Package names

- Published packages use `@pagopa/...` names (for example `@pagopa/io-react-native-wallet` and `@pagopa/expo-integrity`).
- Workspace code depends on and imports publishable libraries by their published name, through the `workspace:` protocol (for example `"@pagopa/io-react-native-wallet": "workspace:*"`).
- Do not use pnpm aliases (e.g. `@io-app-wallet/...`) for workspace libraries: Expo autolinking deduplicates native modules by package name, so a module reached both through an alias and its published name (e.g. as a dependency of another library) is linked twice.
- Do not import monorepo library paths or package internals from workspace application code. The example app lint configuration enforces this.
- Use `@io-app-wallet/source` as the source custom export condition for workspace resolution.
- When adding a new library an entry must be added to the example app eslint configuration, to forbid imports of its monorepo path and internals.