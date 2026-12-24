import {
  ClientIdPrefix,
  createX509HashClientId,
  extractClientIdPrefix,
  parseAuthorizeRequest as sdkParseAuthorizeRequest,
} from "@pagopa/io-wallet-oid4vp";

import type { RelyingPartyConfig, RemotePresentationApi } from "../api";
import type { RawRequestObject } from "./types";

import {
  createVerifyJwtFromJwks,
  partialCallbacks,
} from "../../../utils/callbacks";
import { sdkConfigV1_5 } from "../../../utils/config";
import { IoWalletError } from "../../../utils/errors";
import { JWKS } from "../../../utils/jwk";
import { InvalidRequestObjectError } from "../common/errors";
import { mapToRequestObject } from "./mappers";
import { mapSdkRequestObjectError } from "./sdkErrorMapper";

export const verifyRequestObject: RemotePresentationApi["verifyRequestObject"] =
  async (requestObjectEncodedJwt, { clientId: fullClientId, rpConf }) => {
    const { clientId, prefix } = extractClientIdPrefix(fullClientId);
    const parsedRequestObject = await sdkParseAuthorizeRequest({
      callbacks: {
        getX509CertificateMetadata:
          prefix === ClientIdPrefix.X509_HASH
            ? partialCallbacks.getX509CertificateMetadata
            : undefined,
        hash: partialCallbacks.hash,
        verifyJwt: (signer, jwt) => {
          if (signer.method === "federation" && !signer.trustChain && rpConf) {
            return createVerifyJwtFromJwks(JWKS.parse(rpConf.jwks).keys)(
              signer,
              jwt,
            );
          }

          return partialCallbacks.verifyJwt(signer, jwt);
        },
      },
      config: sdkConfigV1_5,
      requestObjectJwt: requestObjectEncodedJwt,
    }).catch(mapSdkRequestObjectError);

    const rawRequestObject = parsedRequestObject as RawRequestObject;

    if (prefix === ClientIdPrefix.X509_HASH) {
      await validateX509HashClient(fullClientId, rawRequestObject.header.x5c);
      if (fullClientId !== rawRequestObject.payload.client_id) {
        throw new InvalidRequestObjectError(
          "Client ID does not match Request Object",
        );
      }
    }

    if (
      prefix === ClientIdPrefix.OPENID_FEDERATION ||
      prefix === ClientIdPrefix.NONE
    ) {
      validateOpenIDFederationClient(
        rawRequestObject,
        fullClientId,
        clientId,
        rpConf,
      );
    }

    return {
      requestObject: mapToRequestObject(rawRequestObject),
    };
  };

const validateOpenIDFederationClient = (
  requestObject: RawRequestObject,
  fullClientId: string,
  clientId: string,
  rpConf: RelyingPartyConfig | undefined,
) => {
  if (!rpConf) {
    throw new IoWalletError(
      "Relying Party Configuration is required for OpenID Federation clients",
    );
  }

  const isClientIdMatch =
    fullClientId === requestObject.payload.client_id &&
    clientId === rpConf.subject;

  if (!isClientIdMatch) {
    throw new InvalidRequestObjectError(
      "Client ID does not match Request Object or Entity Configuration",
    );
  }
};

const validateX509HashClient = async (
  fullClientId: string,
  certificateChain: string[] = [],
) => {
  const calculatedHash = await createX509HashClientId({
    certificateChain,
    hash: partialCallbacks.hash,
  });

  if (fullClientId !== calculatedHash) {
    throw new InvalidRequestObjectError(
      "x509_hash does not match the hash of the x5c leaf certificate",
    );
  }
};
