# IO app IT-Wallet

This Nx monorepo contains the IT-Wallet implementation used by
[IO, the Italian public services app](https://github.com/pagopa/io-app).

The workspace contains:

| Project | Description |
| --- | --- |
| [`@pagopa/io-wallet-common`](libs/common/README.md) | Shared TypeScript definitions, key schemas and native error guards. |
| [`@pagopa/io-react-native-wallet`](libs/io-react-native-wallet/README.md) | The React Native library containing the IT-Wallet domain logic and APIs. |
| [`@pagopa/expo-integrity`](libs/expo-integrity/README.md) | An Expo module for Android Play Integrity and iOS App Attest, usable to implement the `IntegrityContext`. |
| [`@pagopa/expo-jwt`](libs/expo-jwt/README.md) | An Expo module to decode, sign, verify and encrypt JWTs, used by the wallet library. |
| [`@io-app-wallet/example-app`](apps/example-app/README.md) | An Expo React Native app used to develop and test the libraries in this monorepo. |

Publishable libraries keep their npm name (`@pagopa/...`) and are consumed inside
the workspace by that same name through the `workspace:` protocol, for example
`"@pagopa/expo-integrity": "workspace:*"`. Don't use pnpm aliases: Expo
autolinking deduplicates native modules by package name, so a library reached
both through an alias and through its published name (e.g. as a dependency of
another library) would be linked twice.

Release `@pagopa/io-wallet-common` before libraries that depend on its new
version. Use a GitHub release tagged `io-wallet-common-v<version>` for the
common package and `v<version>` for the wallet. Use `pnpm pack` to build
tarballs so that `workspace:^` becomes a semver dependency for npm consumers.

## Set up the development environment

Install and activate the Node.js version declared in `.node-version` with your
preferred version manager. For example, with `nodenv`:

```sh
nodenv install 
nodenv local # Should match the version in .node-version
```

Enable Corepack and install the workspace dependencies:

```sh
corepack enable
pnpm install
```

## Run workspace tasks

Run tasks through Nx from the repository root:

```sh
pnpm nx run <project>:<target>
```

Validate the projects affected by the current changes:

```sh
pnpm nx affected --targets=test,lint,typecheck
```

Validate every project:

```sh
pnpm nx run-many --targets=test,lint,typecheck --all
```

List the projects in the workspace or inspect the targets available for a
specific project:

```sh
pnpm nx show projects
pnpm nx show project @pagopa/io-react-native-wallet
pnpm nx show project @io-app-wallet/example-app
```
