# Trust Chain Validation

This module implements **Trust Chain validation** for Entity Configurations and Entity Statements in line with the [IT Wallet Federation Specifications](https://italia.github.io/eid-wallet-it-docs/). It ensures that an entity's metadata is trusted by validating a chain of signed JWTs up to a known Trust Anchor.

The validation covers:

* JWT signature verification (using the next entity's JWKS)
* Trust chain ordering (leaf → parent → Trust Anchor)
* Optional X.509 CRL-based certificate validation

## Sequence Diagram

```mermaid
sequenceDiagram
  autonumber
  participant A as Leaf Entity
  participant B as Intermediate (Federation Authority)
  participant C as Trust Anchor

  A->>A: Self-issued Entity Configuration (JWT)
  B->>A: Signed Entity Statement (JWT)
  C->>B: Signed Entity Statement (JWT or self-issued EC)

  Note over A,C: Each JWT is validated with the next issuer's public keys
```

## Errors

| Error                         | Description                                                        |
| ----------------------------- | ------------------------------------------------------------------ |
| `TrustChainEmptyError`        | The input chain is empty.                                          |
| `TrustChainTokenMissingError` | One of the JWTs in the chain is missing.                           |
| `X509ValidationError`         | X.509 certificate validation failed (e.g. revocation, expiration). |
| `FederationError`             | Generic federation processing error.                               |

## Usage

### Validate a trust chain

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";
import { trustAnchorEntityConfiguration } from "./your-data";
import { chain } from "./your-data"; // array of JWTs, starting from leaf

const wallet = new IoWallet({ version: "1.0.0" });

const result = await wallet.Trust.verifyTrustChain(
  trustAnchorEntityConfiguration, 
  chain, 
  {
    connectTimeout: 3000,
    readTimeout: 3000,
    requireCrl: false,
  },
  {
    renewOnFail: true // Optional trust chain renewal
  }
);
```

* The `chain` must be an array of signed JWT strings.
* The first JWT must be a self-issued `EntityConfiguration`.
* The last JWT must be an `EntityStatement` or a self-issued Trust Anchor `EntityConfiguration`.

### Renew a trust chain

[>!NOTE]
> Internal only

```ts
import { renewTrustChain } from "./trust";

const newChain = await renewTrustChain(chain);
```

This will fetch updated JWTs from each authority in the chain.

### Build a trust chain

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";

const wallet = new IoWallet({ version: "1.0.0" });

const chain = await wallet.Trust.buildTrustChain({
  leaf: "https://example-leaf",
  trustAnchor: trustAnchorEntityConfiguration,
});
```

* **leaf**: the entity URL of the subject to be trusted.
* **trustAnchor**: the known trust anchor configuration.
* Returns a list of JWT strings ordered from leaf to trust anchor.


## Trust Chain Structure

| Position | JWT Type                            | Requirements                  |
| -------- | ----------------------------------- |-------------------------------|
| First    | Entity Configuration                | `iss === sub` (self-issued)   |
| Middle   | Entity Statement                    | `iss ≠ sub`, signed by parent |
| Last     | Entity Statement or Trust Anchor EC | Trust Anchor must be known    |

### Build and Validate Example

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";
import { trustAnchorEntityConfiguration } from "./your-data";

const wallet = new IoWallet({ version: "1.0.0" });

const chain = await wallet.Trust.buildTrustChain({
  leaf: "https://example-leaf",
  trustAnchor: trustAnchorEntityConfiguration,
});

const result = await wallet.Trust.verifyTrustChain(trustAnchorEntityConfiguration, chain, {
  connectTimeout: 3000,
  readTimeout: 3000,
  requireCrl: true,
});
```

* This example fetches and builds the full trust chain dynamically, then validates it end-to-end.

## Example Trust Chain

```ts
[
    {
        header: { alg: "ES256", kid: "leaf-kid" },
        payload: { iss: "https://leaf", sub: "https://leaf", jwks: { keys: [...] } }
    },
    {
        header: { alg: "ES256", kid: "intermediate-kid" },
        payload: { iss: "https://intermediate", sub: "https://leaf", jwks: { keys: [...] } }
    },
    {
        header: { alg: "ES256", kid: "ta-kid" },
        payload: { iss: "https://ta", sub: "https://ta", jwks: { keys: [...] } }
    }
]
```

## EUDI Wallet trust model (v1.5.0)

From IT-Wallet specifications 1.5.0 the trust of Issuers and Relying Parties is evaluated with the EUDI Wallet trust model, based on the **Lists of Trusted Entities (LoTE)** defined in ETSI TS 119 602 and published by the European Commission. Each LoTE profile lists the Trust Anchors of a category of entities. The library uses the following ones:

| `LoTEProfile`           | Trust Anchors of                           | Used for                                   |
| ----------------------- | ------------------------------------------ | ------------------------------------------ |
| `EUPIDProvidersList`    | PID Providers                              | Verifying the signer of a PID              |
| `EUPubEAAProvidersList` | Public EAA Providers                       | Verifying a PuB-EAA signer in addition to Member State qualification |
| `EUWRPACProvidersList`  | Access certificate (WRPAC) Providers       | Authenticating Issuers and Relying Parties |
| `EUWRPRCProvidersList`  | Registration certificate (WRPRC) Providers | Authorizing Issuers and Relying Parties    |

### Load the LoTEs

The LoTEs are fetched and validated against the certificates of their signers, which are published in the Official Journal of the European Union. A LoTE that cannot be loaded does not prevent the others from being loaded: it is returned in `failures`.

```ts
import { Trust } from "@pagopa/io-react-native-wallet";

const { lotes, failures } = await Trust.bootstrapLoTEs({
  appFetch,
  loteUrls: {
    [Trust.LoTEProfile.EUPIDProvidersList]: "https://.../pid/lote.jades",
    [Trust.LoTEProfile.EUWRPACProvidersList]: "https://.../wrpac/lote.jades",
    [Trust.LoTEProfile.EUWRPRCProvidersList]: "https://.../wrprc/lote.jades",
  },
  trustedCertificates: ["MIIC..."], // base64 DER certificates of the LoTE signers
});
```

The resulting `lotes` must be passed to the v1.5.0 steps that evaluate trust:

- `CredentialIssuance.evaluateIssuerTrust` and `CredentialIssuance.verifyAndParseCredential`, see [Credential Issuance](../credential/issuance/README.md).
- `RemotePresentation.evaluateVerifierTrust`, see [Credential Presentation](../credential/presentation/README.md).

The LoTEs should be cached by the consumer and refreshed according to their `NextUpdate`.

### Wallet-Relying Party trust evaluation

Issuers and Relying Parties are both Wallet-Relying Parties (WRP). Their trust is evaluated as follows:

1. The WRPAC, carried in the `x5c` header of the signed Issuer metadata or of the Request Object, is validated against the Providers of WRPAC LoTE and authenticates the WRP.
2. The WRPRC, carried as `registration_cert` in `issuer_info` or `verifier_info`, is validated against the Providers of WRPRC LoTE.
3. The WRPRC must be bound to the WRPAC (directly or through an intermediary) and to the `registrar_dataset`, whose `identifier` must match the WRPRC `sub`.
4. The WRPRC must grant the expected entitlement (`PID_Provider` or `PUB_EAA_Provider` for supported Issuers, `Service_Provider` for Relying Parties).
5. The wallet fetches the WRPRC's one-bit status list and verifies the token against that provider's `WRPRC/Revocation` service. Revoked registrations and unavailable or invalid status evidence fail validation.

The example app uses Credimi test lists only in PRE. It retries missing lists and refreshes expired lists. Production requires separately provisioned trust lists and signer certificates.

The validation is strict: a non-compliant artifact makes the entity untrusted and an `EudiTrustError` is thrown.

### Errors

| Error            | Code                     | Description                                                                                                                                      |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EudiTrustError` | `ERR_EUDI_TRUST_FAILED`  | The trust evaluation with the EUDI Wallet trust model failed, e.g. a missing LoTE, an invalid WRPAC or WRPRC, or a failed binding. See `details`. |

## Mocking in Tests

If you're testing in Node (not in React Native), you need to mock X.509 and crypto-native dependencies:

```ts
jest.mock("@pagopa/io-react-native-crypto", () => ({
    verifyCertificateChain: jest.fn().mockResolvedValue({
        isValid: true,
        validationStatus: "VALID",
        errorMessage: undefined,
    }),
    generate: jest.fn().mockResolvedValue({ ... }),
}));
```

Ensure mocked `JWK`s contain an `x5c` array to trigger certificate validation logic during tests.
