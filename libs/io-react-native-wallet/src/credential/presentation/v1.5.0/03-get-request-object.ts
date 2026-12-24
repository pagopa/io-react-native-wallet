import { decode } from "@pagopa/expo-jwt";
import {
  fetchAuthorizationRequest as sdkFetchAuthorizationRequest,
  validateCertificateEndpoints,
} from "@pagopa/io-wallet-oid4vp";

import type { RemotePresentationApi } from "../api";

import { partialCallbacks } from "../../../utils/callbacks";
import { RequestObjectWalletCapabilities } from "../api/types";
import { InvalidRequestObjectError } from "../common/errors";
import { mapSdkFetchAuthRequestError } from "./sdkErrorMapper";

export const getRequestObject: RemotePresentationApi["getRequestObject"] =
  async (
    authorizationRequestUrl,
    { appFetch = fetch, walletCapabilities } = {},
  ) => {
    const walletParams = walletCapabilities
      ? (() => {
          const { wallet_metadata, wallet_nonce } =
            RequestObjectWalletCapabilities.parse(walletCapabilities);
          return { walletMetadata: wallet_metadata, walletNonce: wallet_nonce };
        })()
      : {};

    const result = await sdkFetchAuthorizationRequest({
      authorizeRequestUrl: authorizationRequestUrl,
      callbacks: { fetch: appFetch },
      ...walletParams,
    }).catch(mapSdkFetchAuthRequestError);

    // The actual request_uri is in the QR code, not necessarily in the signed payload.
    const { clientId, requestUri } = result.parsedQrCode;
    if (clientId.startsWith("x509_hash:") && requestUri) {
      const certificate = decode(result.requestObjectJwt).protectedHeader
        .x5c?.[0];
      if (!certificate) {
        throw new InvalidRequestObjectError("Missing WRPAC");
      }
      await validateCertificateEndpoints({
        callbacks: partialCallbacks,
        certificate,
        endpoints: [{ name: "request_uri", uri: requestUri }],
      });
    }

    return {
      requestObjectEncodedJwt: result.requestObjectJwt,
    };
  };
