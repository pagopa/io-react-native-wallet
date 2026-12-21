import { decode as decodeJwt } from "@pagopa/expo-jwt";
import {
  type CredentialIssuance,
  type CredentialStatus,
  IoWallet,
  type ItwVersion,
  type RemotePresentation,
  type Signer,
  Trust,
} from "@pagopa/io-react-native-wallet";
import { v4 as uuidv4 } from "uuid";

import type {
  CredentialResult,
  PidResult,
  SupportedCredentials,
  SupportedCredentialsWithoutPid,
} from "../store/types";
import type { Env } from "./environment";

import appFetch from "../utils/fetch";
import {
  createLocalSignerFor,
  DPOP_KEYTAG,
  regenerateCryptoKey,
} from "./crypto";
import {
  type IssuanceContext,
  type IssuanceEvent,
  notifyIssuer,
  resolveDeferredIssuance,
} from "./deferred";

/**
 * Implements a flow to obtain a generic credential.
 * @param itwVersion IT-Wallet specifications version
 * @param issuerConf - The resolved Issuer configuration (issuer trust already evaluated)
 * @param redirectUri - The redirect URI for the authorization flow
 * @param credentialId - The id of the credential to obtain
 * @param credentialKeyTag - The key tag of the crypto key to bind to the credential
 * @param pid - The PID credential
 * @param walletInstanceAttestation - The Wallet Instance Attestation
 * @param wiaSigner - The Wallet Instance Attestation signer
 * @param scope - (optional) OAuth 2.0 scope forwarded to the PAR, from a credential offer
 * @param issuerState - (optional) issuer state forwarded to the PAR, from a credential offer
 * @param onIssuanceEvent - (optional) callback to track the progress of the issuance
 * @returns The obtained credential result
 */

export const getCredential = async ({
  batchSize = 1,
  credentialId,
  generateKeysWithAttestation,
  issuerConf,
  issuerState,
  itwVersion,
  onIssuanceEvent,
  pid,
  redirectUri,
  scope,
  trustAnchorUrl,
  walletInstanceAttestation,
  wiaSigner,
}: {
  batchSize?: number;
  credentialId: SupportedCredentialsWithoutPid;
  generateKeysWithAttestation: (
    keyTags: string[],
  ) => Promise<string | undefined>;
  issuerConf: CredentialIssuance.IssuerConfig;
  issuerState?: string;
  itwVersion: ItwVersion;
  onIssuanceEvent?: (event: IssuanceEvent) => void;
  pid: PidResult;
  redirectUri: string;
  scope?: string;
  trustAnchorUrl: string;
  walletInstanceAttestation: string;
  wiaSigner: Signer;
}): Promise<CredentialResult> => {
  const wallet = new IoWallet({ version: itwVersion });

  // Start user authorization
  const { clientId, codeVerifier, issuerRequestUri, responseMode } =
    await wallet.CredentialIssuance.startUserAuthorization(
      issuerConf,
      [credentialId],
      { proofType: "none" },
      {
        appFetch,
        issuerState,
        redirectUri,
        scope,
        walletInstanceAttestation,
        wiaSigner,
      },
    );

  const requestObject =
    await wallet.CredentialIssuance.getRequestedCredentialToBePresented(
      issuerRequestUri,
      clientId,
      issuerConf,
      appFetch,
    );

  const evaluatedDcqlQuery = await wallet.RemotePresentation.evaluateDcqlQuery(
    requestObject.dcql_query as RemotePresentation.DcqlQuery,
    [[createLocalSignerFor(pid.keyTag), pid.credential]],
  );

  let code: string;
  if (responseMode === "form_post.jwt") {
    // Complete the user authorization via form_post.jwt mode
    ({ code } =
      await wallet.CredentialIssuance.completeUserAuthorizationWithFormPostJwtMode(
        requestObject,
        issuerConf,
        evaluatedDcqlQuery,
        { appFetch, wiaSigner },
      ));
  } else {
    // Complete the user authorization via query mode
    ({ code } =
      await wallet.CredentialIssuance.completeEaaUserAuthorizationWithQueryMode(
        requestObject,
        issuerConf,
        evaluatedDcqlQuery,
        redirectUri,
        { appFetch },
      ));
  }

  // Generate the DPoP context which will be used for the whole issuance flow
  await regenerateCryptoKey(DPOP_KEYTAG);
  const dPopSigner = createLocalSignerFor(DPOP_KEYTAG);

  const { accessToken } = await wallet.CredentialIssuance.authorizeAccess(
    issuerConf,
    code,
    redirectUri,
    codeVerifier,
    {
      appFetch,
      dPopSigner,
      walletInstanceAttestation,
      wiaSigner,
    },
  );

  // For simplicity, in this example flow we work on a single credential.
  const [firstAuthorizationDetail] = accessToken.authorization_details;
  if (!firstAuthorizationDetail) {
    throw new Error("No authorization details found in the access token");
  }
  const { credential_configuration_id, credential_identifiers } =
    firstAuthorizationDetail;

  // Create as many key tags as the batch size
  const keyTags = Array.from({ length: batchSize }, () => uuidv4().toString());
  const keyAttestation = await generateKeysWithAttestation(keyTags);
  const credentialSigners = keyTags.map(createLocalSignerFor);

  const [firstCredentialSigner] = credentialSigners;
  if (!firstCredentialSigner) {
    throw new Error("No signer generated for the credential batch");
  }

  const [firstCredentialIdentifier] = credential_identifiers;
  if (!firstCredentialIdentifier) {
    throw new Error("No credential identifiers found in the access token");
  }

  const issuanceCtx: IssuanceContext = {
    accessToken,
    accessTokenObtainedAt: Date.now(),
    credentialConfigurationId: credential_configuration_id,
    dPopSigner,
    issuerConf,
    onEvent: onIssuanceEvent,
    wallet,
    walletInstanceAttestation,
    wiaSigner,
  };

  const credentialResult = await requestCredentials(
    issuanceCtx,
    accessToken,
    clientId,
    {
      credential_configuration_id,
      credential_identifier: firstCredentialIdentifier,
    },
    credentialSigners,
    keyAttestation,
  );

  // If the issuance is deferred, wait until the credentials are issued
  const { ctx, result } = await resolveDeferredIssuance(
    credentialResult,
    issuanceCtx,
  );

  // In the example app we are not interested in storing the entire batch: it is sufficient
  // that the batch size is respected, so we return only the first credential for simplicity.
  // For production use cases, you should properly handle the entire batch.
  const [firstCredentialResult] = result.credentials;
  if (!firstCredentialResult) {
    throw new Error("No credential returned by the issuance flow");
  }
  const { credential, format } = firstCredentialResult;

  const x509CertRoot =
    format === "mso_mdoc" || itwVersion !== "1.0.0"
      ? await getTrustAnchorX509Certificate(itwVersion, trustAnchorUrl)
      : undefined;

  const credentialKeyTag = keyTags[0];
  if (!credentialKeyTag) {
    throw new Error("No key tag generated for the credential batch");
  }
  const credentialSigner = firstCredentialSigner;

  // Parse and verify the credential. The ignoreMissingAttributes flag must be set to false or omitted in production.
  const { parsedCredential } =
    await wallet.CredentialIssuance.verifyAndParseCredential(
      issuerConf,
      credential,
      credential_configuration_id,
      { credentialSigner, ignoreMissingAttributes: true },
      x509CertRoot,
    ).catch(async (error: unknown) => {
      await notifyIssuer(ctx, result.notificationId, "credential_failure");
      throw error;
    });

  await notifyIssuer(ctx, result.notificationId, "credential_accepted");

  return {
    credential,
    credentialConfigurationId: credential_configuration_id,
    credentialType:
      credential_configuration_id as SupportedCredentialsWithoutPid,
    format,
    keyTag: credentialKeyTag,
    parsedCredential,
  };
};

/**
 * Requests a single credential or a batch of credentials, depending on the number of signers.
 * @returns The immediate or deferred result of the credential request
 */
const requestCredentials = async (
  { dPopSigner, issuerConf, wallet }: IssuanceContext,
  accessToken: CredentialIssuance.TokenResponse,
  clientId: string,
  credentialDefinition: {
    credential_configuration_id: string;
    credential_identifier: string;
  },
  credentialSigners: Signer[],
  keyAttestation: string | undefined,
) => {
  const [credentialSigner] = credentialSigners;
  if (!credentialSigner) {
    throw new Error("No signer generated for the credential batch");
  }

  return credentialSigners.length > 1
    ? wallet.CredentialIssuance.obtainCredentialsBatch(
        issuerConf,
        accessToken,
        clientId,
        credentialDefinition,
        { appFetch, credentialSigners, dPopSigner, keyAttestation },
      )
    : wallet.CredentialIssuance.obtainCredential(
        issuerConf,
        accessToken,
        clientId,
        credentialDefinition,
        { appFetch, credentialSigner, dPopSigner, keyAttestation },
      );
};

/**
 * This function is for development use only and should not be used in production
 *
 * @param itwVersion IT-Wallet specifictions version
 * @param trustAnchorUrl The TA url
 * @returns The base64 encoded Trust Anchor's CA
 */
export const getTrustAnchorX509Certificate = async (
  itwVersion: ItwVersion,
  trustAnchorUrl: string,
) => {
  const wallet = new IoWallet({ version: itwVersion });
  const trustAnchorEntityConfig =
    await wallet.Trust.getTrustAnchorEntityConfiguration(trustAnchorUrl, {
      appFetch,
    });
  const taHeaderKid = trustAnchorEntityConfig.jwt.header.kid;
  const taSigningJwk = trustAnchorEntityConfig.keys.find(
    (key) => key.kid === taHeaderKid,
  );

  if (!taSigningJwk) {
    throw new Trust.Errors.FederationError(
      `Cannot derive X.509 Trust Anchor certificate: JWK with kid '${taHeaderKid}' not found in Trust Anchor's JWKS.`,
      { reason: "JWK not found for header kid", trustAnchorKid: taHeaderKid },
    );
  }

  if (taSigningJwk.x5c && taSigningJwk.x5c.length > 0 && taSigningJwk.x5c[0]) {
    return taSigningJwk.x5c[0];
  }

  throw new Trust.Errors.FederationError(
    `Cannot derive X.509 Trust Anchor certificate: JWK with kid '${taHeaderKid}' does not contain a valid 'x5c' certificate array.`,
    { reason: "Missing or empty x5c in JWK", trustAnchorKid: taHeaderKid },
  );
};

/**
 * Implements a flow to obtain a credential status assertion.
 * @param credentialIssuerUrl - The credential issuer URL
 * @param credential - The credential to obtain the status assertion for
 * @param format - The format of the credential, e.g. "sd-jwt"
 * @param credentialSigner - The credential signer associated with the credential
 * @param credentialType - The type of the credential
 * @returns The credential status assertion
 */
export interface CredentialStatusAssertionResult {
  credentialType: SupportedCredentials;
  parsedStatusAssertion: CredentialStatus.ParsedStatusAssertion;
  statusAssertion: string;
}

export const getCredentialStatusAssertion = async (
  itwVersion: ItwVersion,
  credentialIssuerUrl: string,
  credential: string,
  format: CredentialIssuance.CredentialFormat,
  credentialSigner: Signer,
  wiaSigner: Signer,
  credentialType: SupportedCredentials,
): Promise<CredentialStatusAssertionResult> => {
  const wallet = new IoWallet({ version: itwVersion });

  if (!wallet.CredentialStatus.statusAssertion.isSupported) {
    throw new Error(
      `Status assertion is not supported in version ${itwVersion}`,
    );
  }

  // Evaluate issuer trust
  const { issuerConf } =
    await wallet.CredentialIssuance.evaluateIssuerTrust(credentialIssuerUrl);

  const statusAssertion = await wallet.CredentialStatus.statusAssertion.get(
    issuerConf,
    credential,
    format,
    { credentialSigner, wiaSigner },
  );

  const parsedStatusAssertion =
    await wallet.CredentialStatus.statusAssertion.verifyAndParse(
      issuerConf,
      statusAssertion,
      credential,
      format,
    );

  return {
    ...statusAssertion,
    ...parsedStatusAssertion,
    credentialType,
  };
};

/**
 * Get the status of a credential via the Token Status List.
 * @param itwVersion IT-Wallet specifications version
 * @param env The environment variables
 * @param credentialType The type of the credential
 * @param credential The raw credential to obtain the status for
 * @param format The format of the credential
 * @returns The credential status
 */
export const getCredentialStatusFromStatusList = async (
  itwVersion: ItwVersion,
  env: Env,
  credential: string,
  credentialType: string,
  format: CredentialIssuance.CredentialFormat,
) => {
  const wallet = new IoWallet({ version: itwVersion });

  if (!wallet.CredentialStatus.statusList.isSupported) {
    throw new Error(`Status list is not supported in version ${itwVersion}`);
  }

  const keys = await getKeysForStatusListVerification(
    itwVersion,
    env,
    credential,
    credentialType,
  );

  const { idx, statusList: statusListJwt } =
    await wallet.CredentialStatus.statusList.get(credential, format, {
      appFetch,
    });
  const statusList = await wallet.CredentialStatus.statusList.verifyAndParse(
    keys,
    statusListJwt,
  );

  const result = wallet.CredentialStatus.statusList.getStatus(
    statusList.status_list,
    idx,
  );

  return {
    statusList,
    ...result,
  };
};

const getKeysForStatusListVerification = async (
  itwVersion: ItwVersion,
  env: Env,
  credential: string,
  credentialType: string,
) => {
  if (credentialType === "keyAttestation") {
    const decodedWua = decodeJwt(credential);

    const { payload } = await fetch(
      `${decodedWua.payload.iss}/.well-known/openid-federation`,
    )
      .then((res) => res.text())
      .then(decodeJwt);

    // This type should be parsed and validated more robustly (or even moved to the library),
    // but for simplicity it is casted to the expected shape as this is just an example.
    const walletProviderJwt = payload as {
      metadata: {
        wallet_solution: {
          jwks: { keys: CredentialIssuance.IssuerConfig["keys"] };
        };
      };
    };

    return walletProviderJwt.metadata.wallet_solution.jwks.keys;
  }

  const wallet = new IoWallet({ version: itwVersion });
  const issuerUrl =
    credentialType === "PersonIdentificationData"
      ? env.WALLET_PID_PROVIDER_BASE_URL
      : env.WALLET_EAA_PROVIDER_BASE_URL;

  const { issuerConf } = await wallet.CredentialIssuance.evaluateIssuerTrust(
    issuerUrl.value(itwVersion),
  );
  return issuerConf.keys;
};
