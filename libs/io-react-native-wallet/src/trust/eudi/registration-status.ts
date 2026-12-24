import { decode } from "@pagopa/expo-jwt";
import {
  LoTEProfile,
  type ParsedLoTE,
  validateCertificateChainAgainstLoTE,
  type validateWRPRC,
} from "@pagopa/io-wallet-eudi-trust";
import { z } from "zod";

import { StatusList } from "../../credential/status/api/types";
import { getStatus } from "../../credential/status/v1.5.0/03-get-status";
import { getJwkFromCertificateChain } from "../../utils/crypto";
import { verifyJwt } from "../../utils/jwt";
import { EudiTrustError } from "../common/errors";
import { trustCallbacks } from "./callbacks";

const statusHeader = z.object({
  typ: z.literal("statuslist+jwt"),
  x5c: z.tuple([z.string().min(1)], z.string().min(1)),
});

const service = "http://uri.etsi.org/19602/SvcType/WRPRC";

const fetchStatusToken = async (uri: string, appFetch: typeof fetch) => {
  const response = await appFetch(uri, {
    headers: {
      Accept: "application/statuslist+jwt",
      "Cache-Control": "no-cache",
    },
    redirect: "error",
  });
  const mediaType = response.headers.get("content-type")?.split(";")[0];
  if (
    !response.ok ||
    response.redirected ||
    mediaType?.trim().toLowerCase() !== "application/statuslist+jwt"
  ) {
    throw new EudiTrustError("Invalid WRPRC status list response");
  }
  return response.text();
};

export const verifyRegistrationStatus = async (
  { header, trustAnchor, wrprc }: Awaited<ReturnType<typeof validateWRPRC>>,
  lote: ParsedLoTE,
  appFetch: typeof fetch = fetch,
) => {
  const { idx, uri } = wrprc.status.status_list;
  if (
    header.x5c.includes(trustAnchor) ||
    new URL(uri).protocol !== "https:" ||
    !Number.isSafeInteger(idx) ||
    idx < 0
  ) {
    throw new EudiTrustError("Invalid WRPRC chain or status URI");
  }

  // A different provider's revocation service cannot attest this registration.
  const providers = lote.document.TrustedEntitiesList?.filter((entity) =>
    entity.TrustedEntityServices.some(
      ({ ServiceInformation: info }) =>
        info.ServiceTypeIdentifier === `${service}/Issuance` &&
        info.ServiceDigitalIdentity.X509Certificates?.some(
          ({ val }) => val === trustAnchor,
        ),
    ),
  );
  if (!providers?.length) {
    throw new EudiTrustError("Unknown WRPRC provider");
  }

  const token = await fetchStatusToken(uri, appFetch);
  const { x5c } = statusHeader.parse(decode(token).protectedHeader);
  const anchor = await validateCertificateChainAgainstLoTE({
    callbacks: trustCallbacks,
    chain: x5c,
    lote: {
      ...lote,
      document: { ...lote.document, TrustedEntitiesList: providers },
    },
    profile: LoTEProfile.EUWRPRCProvidersList,
    serviceTypeIdentifier: `${service}/Revocation`,
  });
  if (x5c.includes(anchor)) {
    throw new EudiTrustError(
      "The status list chain must exclude its trust anchor",
    );
  }
  const { payload } = await verifyJwt(
    token,
    await getJwkFromCertificateChain(x5c),
    { clockTolerance: 0 },
  );
  const list = StatusList.parse(payload);
  const now = Date.now() / 1000;
  if (
    list.sub !== uri ||
    list.iat > now ||
    (list.exp !== undefined && list.exp <= now) ||
    list.status_list.bits !== 1 ||
    getStatus(list.status_list, idx).status !== "valid"
  ) {
    throw new EudiTrustError("Invalid or revoked WRPRC");
  }
};
