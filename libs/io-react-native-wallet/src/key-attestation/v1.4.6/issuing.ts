import { SignJWT, thumbprint } from "@pagopa/io-react-native-jwt";
import { Platform } from "react-native";

import type { KeyAttestationSupportedApi, KeyToAttest } from "../api";

import { getWalletProviderClient } from "../../client";
import { assertLocalSigners, toCryptoContext } from "../../utils/crypto";
import {
  IoWalletError,
  ResponseErrorBuilder,
  WalletProviderResponseError,
  WalletProviderResponseErrorCodes,
} from "../../utils/errors";
import { toIntegrityClaims } from "../../utils/integrity";
import { fixBase64EncodingOnKey, JWK } from "../../utils/jwk";
import { Logger, LogLevel } from "../../utils/logging";
import { KeyAttestationResponse } from "./types";

/**
 * Create a Key Attestation Request in JWT format for the provided key.
 * @param keyToAttest The key to attest, with its signer and optional Android key attestation
 * @returns The key attestation request JWT, the public key and the original signer
 */
const createKeyAttestationRequest = async ({
  attestation,
  signer,
}: KeyToAttest) => {
  if (Platform.OS === "android" && !attestation) {
    throw new IoWalletError(
      "Missing Android key attestation: the generated key pair must be hardware-backed",
    );
  }

  const publicKey = JWK.parse(await signer.getPublicKey());

  const requestJwt = await new SignJWT(toCryptoContext(signer))
    .setProtectedHeader({
      kid: publicKey.kid,
      typ: "key-attestation-request+jwt",
    })
    .setPayload({
      cnf: {
        jwk: fixBase64EncodingOnKey(publicKey),
      },
      wscd_key_attestation: {
        storage_type: "LOCAL_NATIVE",
        ...(attestation && { attestation }),
      },
    })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign();

  return { keyAttestationRequestJwt: requestJwt, publicKey, signer };
};

export const getChallenge: KeyAttestationSupportedApi["getChallenge"] = async (
  { walletProviderBaseUrl },
  { appFetch = fetch } = {},
) => {
  const api = getWalletProviderClient({ appFetch, walletProviderBaseUrl });
  const { nonce } = await api.get("/nonce");
  Logger.log(
    LogLevel.DEBUG,
    `Challenge obtained from ${walletProviderBaseUrl}: ${nonce}`,
  );
  return nonce;
};

export const getAttestation: KeyAttestationSupportedApi["getAttestation"] =
  async (
    { walletProviderBaseUrl, walletSolutionId, walletSolutionVersion },
    {
      appFetch = fetch,
      challenge: nonce,
      integrityContext,
      keysToAttest: keys,
    },
  ) => {
    if (keys.length === 0) {
      throw new IoWalletError("At least one key to attest must be provided");
    }

    assertLocalSigners("1.4.6", ...keys.map((k) => k.signer));

    const api = getWalletProviderClient({ appFetch, walletProviderBaseUrl });

    const keysToAttest = await Promise.all(
      keys.map(createKeyAttestationRequest),
    );

    // Use the first key to attest to sign the WUA Request JWT
    const signatureKey = keysToAttest.at(0);

    if (!signatureKey) {
      throw new IoWalletError(
        "No signature key available for signing the WUA request",
      );
    }

    const hardwareKeyTag = integrityContext.getHardwareKeyTag();

    const clientData = {
      challenge: nonce,
      jwk_thumbprints: await Promise.all(
        keysToAttest.map((k) => thumbprint(k.publicKey)),
      ),
    };

    const hardwareSignatureWithAuthData =
      await integrityContext.getHardwareSignatureWithAuthData(
        JSON.stringify(clientData),
      );

    const signedAttestationRequest = await new SignJWT(
      toCryptoContext(signatureKey.signer),
    )
      .setProtectedHeader({
        kid: signatureKey.publicKey.kid,
        typ: "wua-request+jwt",
      })
      .setPayload({
        cnf: {
          jwk: fixBase64EncodingOnKey(signatureKey.publicKey),
        },
        hardware_key_tag: hardwareKeyTag,
        hardware_signature: hardwareSignatureWithAuthData.signature,
        ...toIntegrityClaims(hardwareSignatureWithAuthData),
        iss: hardwareKeyTag,
        keys_to_attest: keysToAttest.map((k) => k.keyAttestationRequestJwt),
        nonce,
        platform: Platform.OS,
        wallet_solution_id: walletSolutionId,
        wallet_solution_version: walletSolutionVersion,
      })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign();

    Logger.log(
      LogLevel.DEBUG,
      `Signed attestation request: ${signedAttestationRequest}`,
    );

    const response = await api
      .post("/key-attestations", {
        body: signedAttestationRequest,
        header: {
          "Content-Type": "text/plain",
        },
      })
      .then(KeyAttestationResponse.parse)
      .catch(handleKeyAttestationCreationError);

    Logger.log(
      LogLevel.DEBUG,
      `Obtained Key Attestation: ${response.key_attestation}`,
    );

    return {
      attestation: response.key_attestation,
      format: "jwt",
    };
  };

const handleKeyAttestationCreationError = (e: unknown) => {
  Logger.log(
    LogLevel.ERROR,
    `An error occurred while calling the Key Attestation endpoint: ${e}`,
  );

  if (!(e instanceof WalletProviderResponseError)) {
    throw e;
  }

  throw new ResponseErrorBuilder(WalletProviderResponseError)
    .handle(409, {
      code: WalletProviderResponseErrorCodes.WalletInstanceIntegrityFailed,
      message:
        "Unable to get a key attestation for a Wallet Instance that failed the integrity check",
    })
    .handle("*", {
      code: WalletProviderResponseErrorCodes.KeyAttestationIssuingFailed,
      message: "Unable to obtain key attestation",
    })
    .buildFrom(e);
};
