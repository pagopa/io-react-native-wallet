# Credential Presentation

This flow is used for remote presentation, allowing a user with a valid Wallet Instance to remotely present credentials to a Relying Party (Verifier). The presentation flow adheres to the [IT Wallet 0.9.x specification](https://italia.github.io/eid-wallet-it-docs/v0.9.3/en/relying-party-solution.html).

The Relying Party provides the Wallet with a Request Object that contains the requested credentials and claims. The Wallet validates the Request Object and asks the user for consent. Then the Wallet creates an encrypted Authorization Response that contains the Verifiable Presentation with the requested data (`vp_token`) and sends it to the Relying Party.

## Sequence Diagram

```mermaid
sequenceDiagram
  autonumber
  participant I as User (Wallet Instance)
  participant O as Relying Party (Verifier)

  O->>+I: QR-CODE: Authorization Request (`request_uri`)
  I->>+O: GET: Verifier's Entity Configuration
  O->>+I: Respond with metadata (including public keys)
  I->>+O: GET: Request Object, resolved from `request_uri`
  O->>+I: Respond with the Request Object
  I->>+I: Validate Request Object and give consent
  I->>+O: POST: Authorization Response with encrypted VP token
  O->>+I: Respond with optional `redirect_uri`
```

## Relying Party trust

The Relying Party trust is evaluated according to the Client Identifier Prefix of the `client_id`:

- `openid_federation` (or no prefix): the Relying Party Entity Configuration is resolved with `evaluateRelyingPartyTrust`, **before** fetching the Request Object, and passed as `rpConf` to the next steps.
- `x509_hash` (from v1.5.0): call `verifyRequestObject` and then `evaluateVerifierTrust` on the same JWT. No `rpConf` is needed in the following steps.

`evaluateVerifierTrust` requires the Providers of WRPAC and WRPRC Lists of Trusted Entities, loaded with `Trust.bootstrapLoTEs` (see [Trust](../../trust/README.md)). It:

1. validates the access certificate (WRPAC) in the `x5c` header of the Request Object and verifies the Request Object signature with it;
2. validates the registration certificate (WRPRC) in `verifier_info`, its binding to the WRPAC and to the `registrar_dataset`, and the `Service_Provider` entitlement;
3. compares the credentials and claims requested in the DCQL query with the ones the Relying Party is registered for.

Requests outside the registered scope do not make the Relying Party untrusted: they are returned in `unregisteredRequests` and must be shown to the User, together with the `relyingParty` information. In the intermediated flow, `relyingParty` describes the intermediated Relying Party and not the intermediary.

The method is optional, so its presence must be checked before calling it.

## Mapped results

| Error                       | Description|
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `InvalidRequestObject`      | The Request Object is not valid, for instance it is malformed or its signature cannot be verified.                                                     |
| `EudiTrustError`            | The Relying Party is not trusted with the EUDI Wallet trust model (v1.5.0, `x509_hash` Client Identifier Prefix). See `details`.                       |
| `DcqlError`                 | The DCQL query cannot be evaluated because it contains errors.                                                                                         |
| `CredentialsNotFoundError`  | The presentation cannot be completed because the Wallet does not contain all requested credentials. The missing credentials can be found in `details`. |
| `RelyingPartyResponseError` | Error in the Relying Party's response. See the next table for more details.                                                                            |

#### RelyingPartyResponseError
The following HTTP errors are mapped to a `RelyingPartyResponseError` with specific codes.

| HTTP Status  | Error Code                              | Description                                                                                                  |
| ------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `400`, `403` | `ERR_RP_INVALID_AUTHORIZATION_RESPONSE` | The Relying Party rejected the Authorization Response sent by the Wallet because it was deemed invalid.      |
| `*`          | `ERR_RP_GENERIC_ERROR`                  | This is a generic error code to map unexpected errors that occurred when interacting with the Relying Party. |


## Examples

<details>
  <summary>Remote Presentation flow</summary>

**Note:** To successfully complete a remote presentation, the Wallet Instance must be in a valid state with a valid Wallet Instance Attestation.

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet"

const wallet = new IoWallet({ version: "1.0.0" })

// Retrieve and scan the qr-code, decode it and get its parameters
const qrCodeParams = decodeQrCode(qrCode)

// Start the issuance flow
const {
  request_uri,
  client_id,
  request_uri_method,
  state
} = wallet.RemotePresentation.startFlowFromQR(qrCodeParams);

// Get the Relying Party's Entity Configuration and evaluate trust
const { rpConf } = await wallet.RemotePresentation.evaluateRelyingPartyTrust(client_id);

// Get the Request Object from the RP
const { requestObjectEncodedJwt } =
  await wallet.RemotePresentation.getRequestObject(request_uri);

// Validate the Request Object
const { requestObject } = await wallet.RemotePresentation.verifyRequestObject(
  requestObjectEncodedJwt,
  { clientId: client_id, rpConf }
);

// All the credentials that might be requested by the Relying Party, each with the Signer bound to its key
const credentialsSdJwt = [
  [credential1Signer, "eyJraWQiOiItRl82VWdhOG4zVmVnalkyVTdZVUhLMXpMb2FELU5QVGM2M1JNSVNuTGF3IiwidHlwIjoidmMrc2Qtand0IiwiYWxnIjoiRVMyNTYifQ.eyJfc2"],
  [credential2Signer, "eyJ0eXAiOiJ2YytzZC1qd3QiLCJhbGciOiJFUzI1NiIsImtpZCI6Ii1GXzZVZ2E4bjNWZWdqWTJVN1lVSEsxekxvYUQtTlBUYzYzUk1JU25MYXcifQ.ew0KIC"]
];

// Optionally, mdoc credentials can be passed as third argument in the same format
const result = await wallet.RemotePresentation.evaluateDcqlQuery(
  requestObject.dcql_query as DcqlQuery,
  credentialsSdJwt
);

const credentialsToPresent = result.map(
  ({ requiredDisclosures, ...rest }) => ({
    ...rest,
    requestedClaims: requiredDisclosures.map(([, claimName]) => claimName),
  })
);

const remotePresentations =
  await wallet.RemotePresentation.prepareRemotePresentations(
    credentialsToPresent,
    requestObject,
    rpConf,
    // Required only for mdoc credentials: builds and signs the ISO 18013-7 DeviceResponse
    { mdocDeviceResponseGenerator }
  );

const authResponse = await wallet.RemotePresentation.sendAuthorizationResponse(
  requestObject,
  remotePresentations,
  rpConf
);
```

</details>

<details>
  <summary>Relying Party trust with the EUDI Wallet trust model (v1.5.0)</summary>

```ts
import { IoWallet, Trust } from "@pagopa/io-react-native-wallet"
import { ClientIdPrefix, extractClientIdPrefix } from "@pagopa/io-wallet-oid4vp"

const wallet = new IoWallet({ version: "1.5.0" })

const { lotes } = await Trust.bootstrapLoTEs({ loteUrls, trustedCertificates });

const { client_id, state } =
  wallet.RemotePresentation.startFlowFromQR(qrCodeParams);

const { requestObjectEncodedJwt } =
  await wallet.RemotePresentation.getRequestObject(authorizationRequestUrl);

const { requestObject } = await wallet.RemotePresentation.verifyRequestObject(
  requestObjectEncodedJwt,
  { clientId: client_id, state }
);

if (
  extractClientIdPrefix(client_id).prefix === ClientIdPrefix.X509_HASH &&
  wallet.RemotePresentation.evaluateVerifierTrust
) {
  const verifierTrust =
    await wallet.RemotePresentation.evaluateVerifierTrust(requestObjectEncodedJwt, { lotes });
  // For each selected EAA with a policy, call:
  // Trust.evaluateDisclosurePolicy(storedPolicy, verifierTrust, selectedClaimPaths).
  // Show the verified party, purpose, claims, unregistered requests and policy
  // results. Obtain explicit approval before preparing or sending a presentation.
}

// Continue as in the previous example, without rpConf
```

</details>