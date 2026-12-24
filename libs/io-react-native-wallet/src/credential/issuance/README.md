# Credential Issuance

This flow is used to obtain a credential from a credential issuer. Each step in the flow is imported from the related file which is named with a sequential number.

There's a fork in the flow which is based on the type of the credential that is being requested. If the credential is an eID, the flow takes a different path than if it is not an eID.
This is due to the fact that eID credentials require a different authorization flow than other credentials, which is accomplished by a strong authentication method like SPID or CIE.
Credentials instead require a simpler authorization flow and they require other credentials to be presented in order to be issued.

The supported credentials are defined in the entity configuration of the issuer which is evaluted and parsed in the `evaluateIssuerTrust` step. Available credentials are identified with a unique `credential_configuration_id`, that must be used when requesting authorization. The Authorization Server returns an array of **credential identifiers** that map to the `credential_configuration_id` provided: to obtain the credential, one of the credential identifiers (or all of them) must be requested to the credential endpoint.

The IT-Wallet specifications require that the cryptographic keys associated with each credential be stored in a WSCD and attested through a **Key Attestation**, which must be provided to the Issuer when requesting a credential.

Every key used by the flow is provided as a `Signer` (see the [library README](../../../README.md)). In version `1.0.0` only local signers (`kind: "LOCAL"`) are supported and passing a remote signer throws an `UnimplementedFeatureError`.

## Sequence Diagram

```mermaid
graph TD;
    0[WalletInstanceAttestation.getAttestation]
    1[startFlow]
    2[evaluateIssuerTrust]
    3[startUserAuthorization]
    C4[getRequestedCredentialToBePresented]
    C4.1[completeEaaUserAuthorizationWithQueryMode]
    E4[completePidUserAuthorizationWithQueryMode]
    5[authorizeAccess]
    6[KeyAttestation.getAttestation]
    7[obtainCredential]
    8[verifyAndParseCredential]
    credSel{Is credential an eID?}
    proofSel{Requires MRTD PoP?}
    M1[continueUserAuthorizationWithMRTDPoPChallenge]
    subgraph MRTD PoP flow
    M2[verifyAndParseChallengeInfo]
    M3[initChallenge]
    M4[validateChallenge]
    end

    0 --> 1
    1 --> 2
    2 --> 3
    3 --> credSel
    credSel -->|Yes| proofSel
    credSel -->|No| C4
    proofSel --> |Yes| M1
    proofSel --> |No| E4
    C4 --> C4.1
    C4.1 --> 5
    E4 --> 5
    5 --> 6
    6 --> 7
    7 --> 8

    M1 --> M2
    M2 --> M3
    M3 --> M4
    M4 --> E4

```

## Mapped results

The following errors are mapped to a `IssuerResponseError` with specific codes.

| HTTP Status     | Error Code                               | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `201 Created`   | `ERR_CREDENTIAL_ISSUING_NOT_SYNCHRONOUS` | This response is returned by the credential issuer when the request has been queued because the credential cannot be issued synchronously. The consumer should try to obtain the credential at a later time. Although `201 Created` is not considered an error, it is mapped as an error in this context in order to handle the case where the credential issuance is not synchronous. This allows keeping the flow consistent and handle the case where the credential is not immediately available. |
| `403 Forbidden` | `ERR_CREDENTIAL_INVALID_STATUS`          | This response is returned by the credential issuer when the requested credential has an invalid status. It might contain more details in the `reason` property.                                                                                                                                                                                                                                                                                                                                       |
| `404 Not Found` | `ERR_CREDENTIAL_INVALID_STATUS`          | This response is returned by the credential issuer when the authenticated user is not entitled to receive the requested credential. It might contain more details in the `reason` property.                                                                                                                                                                                                                                                                                                           |
| `*`             | `ERR_ISSUER_GENERIC_ERROR`               | This is a generic error code to map unexpected errors that occurred when interacting with the Issuer.                                                                                                                                                                                                                                                                                                                                                                                                 |

## Issuer trust with the EUDI Wallet trust model - v1.5.0

From IT-Wallet specifications v1.5.0 the Issuer trust is evaluated with the EUDI Wallet trust model instead of OpenID Federation. The Lists of Trusted Entities (LoTE) must be loaded with `Trust.bootstrapLoTEs` (see [Trust](../../trust/README.md)) and passed as `lotes` to:

- `evaluateIssuerTrust`: the signed Credential Issuer metadata is fetched from `/.well-known/openid-credential-issuer`. Its access certificate (WRPAC, `x5c` header) and registration certificate (WRPRC, `issuer_info`) are validated against the WRPAC and WRPRC LoTEs, and the `registrar_dataset` must identify the same entity. Only the credential configurations the Issuer is registered to provide (`provides_attestations` of the WRPRC) are included in the returned `IssuerConfig`.
- `getRequestedCredentialToBePresented`: pass `lotes` after `appFetch` for an `x509_hash` PID presentation. Obtain user consent using the returned `verifierTrust` before completing authorization.
- `verifyAndParseCredential`: the signer certificate chain is checked against the PID or PuB-EAA Providers LoTE selected during issuer authorization. The `x509CertRoot` parameter is ignored. For PuB-EAAs, the caller must also supply `verifyPubEaaQualification` to establish the provider and signer qualification against the validated Member State Trusted List. Without it, verification fails. QEAA and non-qualified EAA entitlements are not substitutes for a PuB-EAA entitlement.

Store the configuration's `embedded_disclosure_policy` with each EAA. `evaluateIssuerTrust` resolves the policy from the signed issuer metadata or an exact URI match in `preloadedPolicies`. It never downloads policy data from `policy_uri`.

```ts
const { lotes } = await Trust.bootstrapLoTEs({ loteUrls, trustedCertificates });

const { issuerConf } = await wallet.CredentialIssuance.evaluateIssuerTrust(issuerUrl, { appFetch, lotes });
// ...
const { parsedCredential } = await wallet.CredentialIssuance.verifyAndParseCredential(
  issuerConf,
  credential,
  credential_configuration_id,
  { credentialSigner, lotes },
);
```

The metadata and the trust artifacts are validated strictly: any non-compliance makes the Issuer untrusted. A failed trust evaluation throws an `EudiTrustError`.

## Strong authentication for eID issuance (Query Mode)

The eID issuance requires a strong authentication method. Currently SPID (L2), CieID (L2) and CIE+PIN (L3) are supported. The strong authentication method is determined by the IDP hint which is passed to the `completeUserAuthorizationWithQueryMode` function.

For SPID in production the IDP hint can be found [here](https://registry.spid.gov.it/identity-providers), under the `entityId` field. For pre-production environment the IDP hint is `https://demo.spid.gov.it'`.

For CieID(L2) the IDP hint is `https://idserver.servizicie.interno.gov.it/idp/profile/SAML2/POST/SSO"` for production and `https://collaudo.idserver.servizicie.interno.gov.it/idp/profile/SAML2/POST/SSO` for pre-production.

CIE+PIN(L3) requires a different flow due to the physical card presence. Helper functions are exposed to handle it and the documentation can be found [here](../../cie/README.md).

The expected result from the authentication process is in provided in the query string as defined in the [JWT Secured Authorization Response Mode for OAuth 2.0 (JARM)](https://openid.net/specs/oauth-v2-jarm.html#name-response-mode-queryjwt).

#### eID Substantial Authentication (L2+) with MRTD Verification

MRTD Verification is a sub-flow of the Issuance flow and is used when the requested eID requires **eID Substantial Authentication (LoA3) with MRTD (Machine Readable Travel Document) Verification**. This method provides an alternative to CIEid LoA High authentication, requiring two distinct steps to complete the authorization:

1. **Primary Authentication**: LoA3 electronic identification (SPID or CIEid L2).
2. **MRTD Proof of Possession (PoP)**: Electronic document reading and cryptographic verification.

This process is initiated by the Authorization Server responding to the primary authentication step with a redirect that includes a challenge in the query string, which is handled by the `continueUserAuthorizationWithMRTDPoPChallenge` function. Once the MRTD PoP is completed, the user must continue the PID issuance flow with the `completePidUserAuthorizationWithQueryMode` function.

Complete documentation for the MRTD PoP flow can be found here: [mrtd-pop](./mrtd-pop/README.md)

## Authentication through credentials (Query Mode) - v1.3

When the credential is different than an eID, the flow requires the user to present other credentials in order to obtain the requested one. Starting from IT-Wallet specifications v1.3, the EAA issuance flow uses the query mode to complete the user authorization. This is done through `getRequestedCredentialToBePresented`, followed by evaluating the returned `dcql_query` with `RemotePresentation.evaluateDcqlQuery`, and then by completing the authorization with `completeEaaUserAuthorizationWithQueryMode`.

## Authentication through credentials (Form Post JWT Mode) - v1.0

When the credential is different than an eID, the flow requires the user to present other credentials in order to obtain the requested one. This is done through the `getRequestedCredentialToBePresented`, followed by evaluating the returned `dcql_query` with `RemotePresentation.evaluateDcqlQuery`, and then by completing the authorization with `completeUserAuthorizationWithFormPostJwtMode` or `completeEaaUserAuthorizationWithQueryMode`.

The expected result from the authentication process is in `form_post.jwt` format as defined in [JWT Secured Authorization Response Mode for OAuth 2.0 (JARM)](https://openid.net/specs/oauth-v2-jarm.html#name-response-mode-form_postjwt).

## Batch issuance

To obtain a batch of credentials the Issuance module exposes a dedicated method—`obtainCredentialsBatch`—that returns a list of credentials of the same type with different cryptographic data. For this reason the caller must generate multiple keys and attest them in a single Key Attestation.

## Examples

<details>
  <summary>Credential issuance flow</summary>

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";

const wallet = new IoWallet({ version: "1.0.0" });

// Retrieve the integrity key tag from the store and create its context
const integrityKeyTag = "example"; // Let's assume this is the key tag used to create the wallet instance
const integrityContext = getIntegrityContext(integrityKeyTag);

// generate Key for Wallet Instance Attestation
// ensure the key esists befor starting the issuing process
await regenerateCryptoKey(WIA_KEYTAG); // Let's assume this function regenerates this ephemeral key
const wiaSigner = createSignerFor(WIA_KEYTAG);

const { WALLET_PROVIDER_BASE_URL, WALLET_EAA_PROVIDER_BASE_URL, REDIRECT_URI } =
  env; // Let's assume these are the environment variables

/**
 * Obtains a new Wallet Instance Attestation.
 * WARNING: The integrity context must be the same used when creating the Wallet Instance with the same keytag.
 */
const walletInstanceAttestation =
  await wallet.WalletInstanceAttestation.getAttestation(
    {
      walletProviderBaseUrl: WALLET_PROVIDER_BASE_URL,
      walletSolutionId: "exampleId",
      walletSolutionVersion: "1.2.3",
    },
    {
      wiaSigner,
      integrityContext,
      appFetch,
    }
  );

const credentialKeyTag = uuidv4().toString();
let keyAttestation: string | undefined;

// Obtains a Key Attestation if supported
if (wallet.KeyAttestation.isSupported) {
  keyAttestation = await wallet.KeyAttestation.getAttestation(); // See the Key Attestation README for more details
} else {
  await generate(credentialKeyTag); // Let's assume this function generates a new hardware-backed key pair
}

const pid = {
  credential: "example",
  parsedCredential: "example"
  keyTag: "example";
  credentialType: "PersonIdentificationData";
};

const credentialSigner = createSignerFor(credentialKeyTag);

// Evaluate issuer trust
const { issuerConf } = await wallet.CredentialIssuance.evaluateIssuerTrust(WALLET_EAA_PROVIDER_BASE_URL);

// Start user authorization
const { issuerRequestUri, clientId, codeVerifier, responseMode } =
  await wallet.CredentialIssuance.startUserAuthorization(
    issuerConf,
    ["someCredentialId"],
    { proofType: "none" },
    {
      walletInstanceAttestation,
      redirectUri: REDIRECT_URI,
      wiaSigner,
      appFetch,
    }
  );

const requestObject =
  await wallet.CredentialIssuance.getRequestedCredentialToBePresented(
    issuerRequestUri,
    clientId,
    issuerConf,
    appFetch
  );

const evaluatedDcqlQuery = await wallet.RemotePresentation.evaluateDcqlQuery(
  requestObject.dcql_query,
  [[credentialSigner, pid.credential]]
);

let code: string;
if (responseMode === "form_post.jwt") {
  // Complete the user authorization via form_post.jwt mode
  ({ code } =
    await wallet.CredentialIssuance.completeUserAuthorizationWithFormPostJwtMode(
      requestObject,
      issuerConf,
      evaluatedDcqlQuery,
      { wiaSigner, appFetch }
    ));
} else {
  // Complete the user authorization via query mode
  ({ code } =
    await wallet.CredentialIssuance.completeEaaUserAuthorizationWithQueryMode(
      requestObject,
      issuerConf,
      evaluatedDcqlQuery,
      REDIRECT_URI,
      { appFetch }
    ));
}

// Generate the DPoP context which will be used for the whole issuance flow
await regenerateCryptoKey(DPOP_KEYTAG); // Let's assume this function regenerates this ephemeral key for the DPoP
const dPopSigner = createSignerFor(DPOP_KEYTAG);

const { accessToken } = await wallet.CredentialIssuance.authorizeAccess(
  issuerConf,
  code,
  REDIRECT_URI,
  codeVerifier,
  {
    walletInstanceAttestation,
    wiaSigner,
    dPopSigner,
    appFetch,
  }
);

// For simplicity, in this example flow we work on a single credential.
const { credential_configuration_id, credential_identifiers } =
    accessToken.authorization_details[0]!;

 // Obtain the credential
const { credential, format } = await wallet.CredentialIssuance.obtainCredential(
  issuerConf,
  accessToken,
  clientId,
  {
    credential_configuration_id,
    credential_identifier: credential_identifiers[0],
  },
  {
    credentialSigner,
    dPopSigner,
    keyAttestation, // Required in issuance v1.4
    appFetch,
  }
);

// The certificate below is required to perform the `x5chain` validation of credentials in `mdoc` format.
// In a real-world scenario, it must be obtained from the appropriate endpoint exposed by the Trust Anchor
const mockX509CertRoot = format === "mso_mdoc" ? "base64encodedX509CertRoot" : undefined

/*
 * Parse and verify the credential. The ignoreMissingAttributes flag must be set to false or omitted in production.
 * WARNING: includeUndefinedAttributes should not be set to true in production in order to get only claims explicitly declared by the issuer.
 */
const { parsedCredential } =
  await wallet.CredentialIssuance.verifyAndParseCredential(
    issuerConf,
    credential,
    credential_configuration_id,
    {
      credentialSigner,
      ignoreMissingAttributes: true,
      includeUndefinedAttributes: false
    },
    mockX509CertRoot
  );

const credentialType =
  issuerConf.openid_credential_issuer.credential_configurations_supported[
    credential_configuration_id
  ].scope;

return {
  parsedCredential,
  credential,
  keyTag: credentialKeyTag,
  credentialType,
  credentialConfigurationId: credential_configuration_id,
};
```

</details>

<details>
  <summary>eID issuance flow</summary>

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";

const wallet = new IoWallet({ version: "1.0.0" });

// Retrieve the integrity key tag from the store and create its context
const integrityKeyTag = "example"; // Let's assume this is the key tag used to create the wallet instance
const integrityContext = getIntegrityContext(integrityKeyTag);

// generate Key for Wallet Instance Attestation
// ensure the key esists befor starting the issuing process
await regenerateCryptoKey(WIA_KEYTAG); // Let's assume this function regenerates this ephemeral key
const wiaSigner = createSignerFor(WIA_KEYTAG);

const { WALLET_PROVIDER_BASE_URL, WALLET_EID_PROVIDER_BASE_URL, REDIRECT_URI } =
  env; // Let's assume these are the environment variables

/**
 * Obtains a new Wallet Instance Attestation.
 * WARNING: The integrity context must be the same used when creating the Wallet Instance with the same keytag.
 */
const walletInstanceAttestation =
  await wallet.WalletInstanceAttestation.getAttestation(
    {
      walletProviderBaseUrl: WALLET_PROVIDER_BASE_URL,
      walletSolutionId: "exampleId",
      walletSolutionVersion: "1.2.3",
    },
    {
      wiaSigner,
      integrityContext,
      appFetch,
    }
  );

const idpHit = "https://example.com"; // Let's assume this is the IDP hint

const authorizationContext = idpHint.includes("servizicie")
  ? undefined
  : {
      authorize: openAuthenticationSession, // Let's assume this function opens the browser for the user to authenticate
    };
/*
 * Create credential signer for the PID
 * WARNING: The eID keytag must be persisted and later used when requesting a credential which requires a eID presentation
 */
const credentialKeyTag = uuidv4().toString();
await generate(credentialKeyTag);
const credentialSigner = createSignerFor(credentialKeyTag);

// Evaluate issuer trust
const { issuerConf } = await wallet.CredentialIssuance.evaluateIssuerTrust(
  WALLET_EID_PROVIDER_BASE_URL,
  { appFetch }
);

// Start user authorization
const { issuerRequestUri, clientId, codeVerifier, credentialDefinition } =
  await wallet.CredentialIssuance.startUserAuthorization(
    issuerConf,
    ["dc_sd_jwt_pid"], // Request authorization for one or more credentials
    { proofType: "none" },
    {
      walletInstanceAttestation,
      redirectUri,
      wiaSigner,
      appFetch,
    }
  );

// Complete the authorization process with query mode with the authorizationContext which opens the browser
const { code } =
  await wallet.CredentialIssuance.completePidUserAuthorizationWithQueryMode(
    issuerRequestUri
  );

// Create DPoP context which will be used for the whole issuance flow
await regenerateCryptoKey(DPOP_KEYTAG);
const dPopSigner = createSignerFor(DPOP_KEYTAG);

const { accessToken } = await wallet.CredentialIssuance.authorizeAccess(
  issuerConf,
  code,
  redirectUri,
  codeVerifier,
  {
    walletInstanceAttestation,
    wiaSigner,
    dPopSigner,
    appFetch,
  }
);


const [pidCredentialDefinition] = credentialDefinition;

// Extract the credential_identifier(s) from the access token
// For each one of them, a credential can be obtained by calling `obtainCredential`
const { credential_configuration_id, credential_identifiers } =
    accessToken.authorization_details.find(
      (authDetails) =>
        authDetails.credential_configuration_id ===
        pidCredentialDefinition.credential_configuration_id
    );

// Obtain che eID credential
const { credential, format } = await wallet.CredentialIssuance.obtainCredential(
  issuerConf,
  accessToken,
  clientId,
  {
    credential_configuration_id,
    credential_identifier: credential_identifiers.at(0),
  },
  {
    credentialSigner,
    dPopSigner,
    keyAttestation, // Required in issuance v1.4
    appFetch,
  }
);

// Parse and verify the eID credential
const { parsedCredential, issuedAt, expiration } = await wallet.CredentialIssuance.verifyAndParseCredential(
  issuerConf,
  credential,
  credential_configuration_id,
  { credentialSigner }
);

return {
  parsedCredential,
  credential,
  credentialConfigurationId: credential_configuration_id
  credentialType: "PersonIdentificationData",
  keyTag: credentialKeyTag,
  issuedAt,
  expiration
};
```

The result of this flow is a raw credential and a parsed credential which must be stored securely in the wallet along with its crypto key.

</details>

<details>
  <summary>eID issuance flow with MRTD PoP validation</summary>

```ts
import { IoWallet } from "@pagopa/io-react-native-wallet";

const wallet = new IoWallet({ version: "1.0.0" });

/**
 *
 * Previous steps are the sames as the "eID issuance flow" example
 *
 */

// Start user authorization indicating "mrtd-pop" as the proof type with the idpHint of the
// chosen identification method
const { issuerRequestUri, clientId, codeVerifier, credentialDefinition } =
  await wallet.CredentialIssuance.startUserAuthorization(
    issuerConf,
    [credentialId],
    { proofType: "mrtd-pop", idpHinting: idpHint },
    {
      walletInstanceAttestation,
      redirectUri: redirectUri,
      wiaSigner,
      appFetch,
    }
  );

// Obtain the Authorization URL
const { authUrl } = await wallet.CredentialIssuance.buildAuthorizationUrl(
  issuerRequestUri,
  clientId,
  issuerConf,
  idpHint
);

// Extract challenge info from the Authorization URL
const { challenge_info } =
  await wallet.CredentialIssuance.continueUserAuthorizationWithMRTDPoPChallenge(
    authUrl
  );

// Verify and parse challenge info and extract challenge data: initialization url, session and nonce
const {
  htu: initUrl,
  mrtd_auth_session,
  mrtd_pop_jwt_nonce,
} = await wallet.CredentialIssuance.MRTDPoP.verifyAndParseChallengeInfo(
  issuerConf,
  challenge_info,
  { wiaSigner }
);

// Initialize challenge and obtain the challenge text to sign the CIE PACE protocol and validation url
const {
  htu: validationUrl,
  challenge,
  mrtd_pop_nonce,
} = await wallet.CredentialIssuance.MRTDPoP.initChallenge(
  issuerConf,
  initUrl,
  mrtd_auth_session,
  mrtd_pop_jwt_nonce,
  {
    walletInstanceAttestation,
    wiaSigner,
    appFetch,
  }
);

// CIE cryptographic interaction: you need to sign the challenge with the CIE through NFC interaction
const { nis, mrtds } = /* NFC interactions functions */

// Validate challenge
const { mrtd_val_pop_nonce, redirect_uri } =
  await wallet.CredentialIssuance.MRTDPoP.validateChallenge(
    issuerConf,
    validationUrl,
    mrtd_auth_session,
    mrtd_pop_nonce,
    mrtd,
    ias,
    {
      walletInstanceAttestation,
      wiaSigner,
      appFetch,
    }
  );

// Build the callback url
const { callbackUrl } = await wallet.CredentialIssuance.buildChallengeCallbackUrl(
  redirect_uri,
  mrtd_val_pop_nonce,
  mrtd_auth_session
);

// The generated authUrl must be used to open a browser or webview capable of catching the redirectSchema to perform a get request to the authorization endpoint.
const authRedirectUrl = /* From a browser or webview redirect */

// Complete the authorization process with query mode using the returned callback url
const { code } =
  await wallet.CredentialIssuance.completeUserAuthorizationWithQueryMode(
    authRedirectUrl
  );

/**
 *
 * The next steps are the same as the "eID issuance flow" example
 *
 */
```

The result of this flow is a raw credential and a parsed credential which must be stored securely in the wallet along with its crypto key.

</details>
