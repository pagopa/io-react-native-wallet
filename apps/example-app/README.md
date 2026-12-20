# Example app

The example app is an Expo React Native application used to develop and test
the libraries contained in this monorepo.

Select **Libraries**, then **Expo Integrity**, from the wallet home screen to
invoke each platform's native operations and inspect their results. You can log
in or use **Skip login** to reach the home screen.
Use a physical device, a fresh backend-provided challenge, and a development
build rather than Expo Go. On Android, configure Play Integrity in Google Play
and set the Google Cloud project number in the environment
(`EXPO_PUBLIC_PRE_GOOGLE_CLOUD_PROJECT_NUMBER` or `EXPO_PUBLIC_PROD_GOOGLE_CLOUD_PROJECT_NUMBER`);
the screen uses the one for the selected environment. On iOS, provision the app with App
Attest enabled; the example uses the development entitlement. Results must be
verified on a backend; this screen does not perform verification.
On Android the screen can also read the hardware attestation capabilities,
generate an attestation with an app attest key and a fresh key attestation.

On Android the wallet instance is registered with a hardware key attested by
an app attest key, when supported, and each Wallet Provider request carries
both the Play Integrity token and a fresh hardware key attestation signed by
that attest key. The Wallet Provider verifies the attestation when the token is
missing or not valid, so that devices running GrapheneOS or iodéOS without
Google Play Services can also be used.

Select **Libraries**, then **Expo JWT**, from the wallet home screen to exercise
the `@pagopa/expo-jwt` native operations: sign a JWT with a new
keystore key, then decode it, verify its signature, compute the JWK thumbprint
and encrypt a payload with the public key.

## Prerequisites

Follow the [React Native environment setup guide for your OS](https://reactnative.dev/docs/environment-setup?guide=native) before proceeding. Run the following commands from the monorepo root through Nx.

## Generate the API definition

Generate the wallet-provider API client before running the example app, and again
whenever its OpenAPI specification changes:

```sh
pnpm nx run io-react-native-wallet:generate
```

## Generate the native projects via Expo CNG

This must be run the first time the app is set up, or after changes to the
[`app.json`](app.json) configuration file or native dependencies.

```sh
pnpm nx run example-app:prebuild --clean
```

## Run the app

```sh
pnpm nx run example-app:run-ios
pnpm nx run example-app:run-android
```

To start Metro directly:

```sh
cd apps/example-app
pnpm exec expo start --dev-client --host lan --port 8081
```
