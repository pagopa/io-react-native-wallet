import {
  IoWallet,
  type RemotePresentation,
  type Signer,
} from "@pagopa/io-react-native-wallet";
import {
  ClientIdPrefix,
  extractClientIdPrefix,
} from "@pagopa/io-wallet-oid4vp";

import type { PresentationStateKeys } from "../store/reducers/presentation";
import type { CredentialResult } from "../store/types";

import { selectCredentials } from "../store/reducers/credential";
import { selectEnv, selectItwVersion } from "../store/reducers/environment";
import { selectPid } from "../store/selectors/pid";
import {
  createLocalSignerFor,
  localMdocDeviceResponseGenerator,
} from "../utils/crypto";
import { getLoTEs } from "../utils/eudiTrust";
import appFetch from "../utils/fetch";
import { isDefined } from "../utils/misc";
import { confirmDisclosure } from "../utils/presentationConsent";
import { createAppAsyncThunk } from "./utils";

export interface RemoteCrossDevicePresentationThunkInput {
  allowed: PresentationStateKeys;
  qrcode: string;
}

export interface RemoteCrossDevicePresentationThunkOutput {
  authResponse: RemotePresentation.AuthorizationResponse;
  requestedClaims: string[];
  requestObject: RequestObject;
  /**
   * The outcome of the Relying Party trust evaluation with the EUDIW trust model,
   * only for `x509_hash` Client Identifiers from IT-Wallet 1.5.0.
   */
  verifierTrust?: RemotePresentation.VerifierTrust;
}

export type RequestObject = RemotePresentation.RequestObject;

/**
 * Thunk to present credential.
 */
export const remoteCrossDevicePresentationThunk = createAppAsyncThunk<
  RemoteCrossDevicePresentationThunkOutput,
  RemoteCrossDevicePresentationThunkInput
>("presentation/remote", async (args, { getState }) => {
  const itwVersion = selectItwVersion(getState());
  const wallet = new IoWallet({ version: itwVersion });

  const url = new URL(args.qrcode);

  const qrParams = wallet.RemotePresentation.startFlowFromQR({
    client_id: url.searchParams.get("client_id"),
    request_uri: url.searchParams.get("request_uri"),
    request_uri_method: url.searchParams.get("request_uri_method") as
      | "get"
      | "post",
    state: url.searchParams.get("state"),
  });

  const { clientId, prefix } = extractClientIdPrefix(qrParams.client_id);
  const rpConf =
    prefix === ClientIdPrefix.OPENID_FEDERATION ||
    prefix === ClientIdPrefix.NONE
      ? (await wallet.RemotePresentation.evaluateRelyingPartyTrust(clientId))
          .rpConf
      : undefined;

  const { requestObjectEncodedJwt } =
    await wallet.RemotePresentation.getRequestObject(args.qrcode);

  const { requestObject } = await wallet.RemotePresentation.verifyRequestObject(
    requestObjectEncodedJwt,
    {
      clientId: qrParams.client_id,
      rpConf,
      state: qrParams.state,
    },
  );
  let verifierTrust: RemotePresentation.VerifierTrust | undefined;
  if (prefix === ClientIdPrefix.X509_HASH && itwVersion === "1.5.0") {
    const lotes = await getLoTEs(itwVersion, selectEnv(getState()));
    if (!lotes || !wallet.RemotePresentation.evaluateVerifierTrust) {
      throw new Error("EUDI verifier trust is unavailable");
    }
    verifierTrust = await wallet.RemotePresentation.evaluateVerifierTrust(
      requestObjectEncodedJwt,
      { appFetch, lotes },
    );
  }

  const pid = selectPid(getState());
  if (!pid) {
    throw new Error("PID not found");
  }

  const credentials = Object.values(selectCredentials(getState())).filter(
    isDefined,
  );

  const credentialsSdJwt = [
    pid,
    ...credentials.filter((c) => c.format === "dc+sd-jwt"),
  ].map((c): [Signer, string] => [
    createLocalSignerFor(c.keyTag),
    c.credential,
  ]);

  if (requestObject.dcql_query && args.allowed === "refusalState") {
    return {
      ...(await processRefusedPresentation(wallet, requestObject)),
      verifierTrust,
    };
  }

  return {
    ...(await processPresentation(
      wallet,
      requestObject,
      rpConf,
      credentialsSdJwt,
      credentials,
      verifierTrust,
    )),
    verifierTrust,
  };
});

// DCQL flow
const processPresentation = async (
  wallet: IoWallet,
  requestObject: RequestObject,
  rpConf: RemotePresentation.RelyingPartyConfig | undefined,
  credentialsSdJwt: [Signer, string][],
  credentials: CredentialResult[],
  verifierTrust?: RemotePresentation.VerifierTrust,
) => {
  const mdocs = credentials
    .filter((c) => c.format === "mso_mdoc")
    .map((c): [Signer, string] => [
      createLocalSignerFor(c.keyTag),
      c.credential,
    ]);
  const evaluatedDcqlQuery = await wallet.RemotePresentation.evaluateDcqlQuery(
    requestObject.dcql_query as RemotePresentation.DcqlQuery,
    credentialsSdJwt,
    mdocs,
  );
  if (
    !(await confirmDisclosure(verifierTrust, evaluatedDcqlQuery, credentials))
  ) {
    const authResponse =
      await wallet.RemotePresentation.sendAuthorizationErrorResponse(
        requestObject,
        {
          error: "access_denied",
          errorDescription: "User declined disclosure",
        },
      );
    return { authResponse, requestedClaims: [], requestObject };
  }

  const remotePresentations =
    await wallet.RemotePresentation.prepareRemotePresentations(
      evaluatedDcqlQuery,
      requestObject,
      rpConf,
      { mdocDeviceResponseGenerator: localMdocDeviceResponseGenerator },
    );

  const authResponse =
    await wallet.RemotePresentation.sendAuthorizationResponse(
      requestObject,
      remotePresentations,
      rpConf,
    );

  return {
    authResponse,
    requestedClaims: remotePresentations.presentations.flatMap(
      (c) => c.requestedClaims,
    ),
    requestObject,
  };
};

// Mock an error in the presentation flow
const processRefusedPresentation = async (
  wallet: IoWallet,
  requestObject: RequestObject,
) => {
  const authResponse =
    await wallet.RemotePresentation.sendAuthorizationErrorResponse(
      requestObject,
      {
        error: "invalid_request_object",
        errorDescription: "Mock error during request object validation",
      },
    );
  return { authResponse, requestedClaims: [], requestObject };
};
