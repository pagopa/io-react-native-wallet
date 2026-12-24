import { decode } from "@pagopa/expo-jwt";
import { WRP_ENTITLEMENTS } from "@pagopa/io-wallet-eudi-trust";

import type { RemotePresentationApi } from "../api";

import { EudiTrustError } from "../../../trust/common/errors";
import {
  evaluateWrpTrust,
  findUnregisteredRequests,
} from "../../../trust/eudi";
import { verifyJwt } from "../../../utils/jwt";
import { Logger, LogLevel } from "../../../utils/logging";
import { mapToVerifierTrust } from "./mappers";

export const evaluateVerifierTrust: NonNullable<
  RemotePresentationApi["evaluateVerifierTrust"]
> = async (requestObjectJwt, { appFetch, lotes }) => {
  const { payload, protectedHeader } = decode(requestObjectJwt);

  const { wrpac, wrpacPath, wrprc } = await evaluateWrpTrust({
    appFetch,
    entitlements: [WRP_ENTITLEMENTS.SERVICE_PROVIDER],
    lotes,
    registrationInfo: payload.verifier_info as Parameters<
      typeof evaluateWrpTrust
    >[0]["registrationInfo"],
    x5c: protectedHeader.x5c,
  });

  // The Request Object must be signed with the validated WRPAC
  await verifyJwt(requestObjectJwt, wrpac.publicJwk).catch((e: unknown) => {
    throw new EudiTrustError(
      "The Request Object is not signed with the Access Certificate",
      { reason: e instanceof Error ? e.message : String(e) },
    );
  });

  const dcqlQuery = payload.dcql_query;

  if (!dcqlQuery || typeof dcqlQuery !== "object") {
    throw new EudiTrustError("The Request Object is missing the DCQL query");
  }

  let unregisteredRequests;
  try {
    unregisteredRequests = findUnregisteredRequests(
      dcqlQuery as Record<string, unknown>,
      wrprc,
    );
  } catch (e) {
    throw new EudiTrustError("Invalid DCQL query", {
      reason: e instanceof Error ? e.message : String(e),
    });
  }

  if (unregisteredRequests.length > 0) {
    Logger.log(
      LogLevel.WARN,
      `The Relying Party requests credentials or claims outside its registered scope: ${JSON.stringify(unregisteredRequests)}`,
    );
  }

  return mapToVerifierTrust({
    intermediated:
      wrprc.intermediary !== undefined &&
      wrprc.sub !== getWrpacIdentifier(wrpac),
    unregisteredRequests,
    wrpacPath,
    wrprc,
  });
};

const getWrpacIdentifier = ({
  subject,
}: Awaited<ReturnType<typeof evaluateWrpTrust>>["wrpac"]) =>
  subject.organizationIdentifier ?? subject.serialNumber;
