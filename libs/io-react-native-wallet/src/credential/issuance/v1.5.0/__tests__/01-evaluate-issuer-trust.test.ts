import { decode } from "@pagopa/expo-jwt";
import {
  WRP_ENTITLEMENTS,
  type WRPAC,
  type WRPRCPayload,
} from "@pagopa/io-wallet-eudi-trust";
import { fetchMetadata } from "@pagopa/io-wallet-oid4vci";
import { ValidationError } from "@pagopa/io-wallet-utils";

import type { LoTEs } from "../../../../trust/eudi";

import { evaluateIssuerTrust } from "../01-evaluate-issuer-trust";
import { EudiTrustError } from "../../../../trust/common/errors";
import { evaluateWrpTrust } from "../../../../trust/eudi/wrp";

jest.mock("@pagopa/expo-jwt", () => ({ decode: jest.fn() }));
jest.mock("@pagopa/io-wallet-oid4vci", () => ({
  ...jest.requireActual("@pagopa/io-wallet-oid4vci"),
  fetchMetadata: jest.fn(),
}));

jest.mock("../../../../trust/eudi/wrp", () => ({
  ...jest.requireActual("../../../../trust/eudi/wrp"),
  evaluateWrpTrust: jest.fn(),
}));

const ISSUER_URL = "https://issuer.example";
const IDENTIFIER = "NTRIT-00399810589";

const credentialMetadata = { display: [{ locale: "en", name: "Credential" }] };

const issuerMetadata = {
  discoveredVia: "oid4vci",
  metadata: {
    oauth_authorization_server: {
      authorization_endpoint: `${ISSUER_URL}/authorize`,
      issuer: ISSUER_URL,
      jwks: { keys: [{ kid: "as-key", kty: "EC" }] },
      pushed_authorization_request_endpoint: `${ISSUER_URL}/par`,
      token_endpoint: `${ISSUER_URL}/token`,
    },
    openid_credential_issuer: {
      credential_configurations_supported: {
        dc_sd_jwt_PID: {
          credential_metadata: credentialMetadata,
          format: "dc+sd-jwt",
          scope: "pid_sd_jwt",
          vct: "urn:eudi:pid:1",
        },
        mso_mdoc_mDL: {
          credential_metadata: credentialMetadata,
          doctype: "org.iso.18013.5.1.mDL",
          format: "mso_mdoc",
          scope: "mdl",
        },
        mso_mdoc_PID: {
          credential_metadata: credentialMetadata,
          doctype: "eu.europa.ec.eudi.pid.1",
          format: "mso_mdoc",
          scope: "pid_mdoc",
        },
      },
      credential_endpoint: `${ISSUER_URL}/credential`,
      credential_issuer: ISSUER_URL,
      display: [{ locale: "en", name: "EUDI-PID-ISSUER" }],
      issuer_info: [{ data: "wrprc-jwt", format: "registration_cert" }],
      jwks: { keys: [{ kid: "ci-key", kty: "EC" }] },
      nonce_endpoint: `${ISSUER_URL}/nonce`,
    },
  },
  x5c: ["wrpac", "ca"],
};

const wrpac = {
  subject: { organizationIdentifier: IDENTIFIER },
} as unknown as WRPAC;

const wrprc = {
  entitlements: [WRP_ENTITLEMENTS.PID_PROVIDER],
  name: "pre.pid.eudiwallet.ipzs.it",
  provides_attestations: [
    { format: "dc+sd-jwt", meta: { vct_values: ["urn:eudi:pid:1"] } },
    { format: "mso_mdoc", meta: { doctype_value: "eu.europa.ec.eudi.pid.1" } },
  ],
  sub: IDENTIFIER,
  sub_ln: "Istituto Poligrafico e Zecca dello Stato S.P.A.",
} as unknown as WRPRCPayload;

const lotes = {} as LoTEs;

describe("evaluateIssuerTrust", () => {
  beforeEach(() => {
    jest.mocked(decode).mockReturnValue({
      payload: issuerMetadata.metadata.openid_credential_issuer,
      protectedHeader: {},
    });
    jest
      .mocked(fetchMetadata)
      .mockResolvedValue(
        issuerMetadata as unknown as Awaited<ReturnType<typeof fetchMetadata>>,
      );
    jest
      .mocked(evaluateWrpTrust)
      .mockResolvedValue({ wrpac, wrpacPath: [], wrprc });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("keeps only the credential configurations the Issuer is registered to provide", async () => {
    const { issuerConf } = await evaluateIssuerTrust(ISSUER_URL, { lotes });

    expect(
      Object.keys(issuerConf.credential_configurations_supported).sort(),
    ).toEqual(["dc_sd_jwt_PID", "mso_mdoc_PID"]);
    expect(issuerConf.federation_entity.organization_name).toBe(
      "Istituto Poligrafico e Zecca dello Stato S.P.A.",
    );
    expect(evaluateWrpTrust).toHaveBeenCalledWith(
      expect.objectContaining({
        registrationInfo: [{ data: "wrprc-jwt", format: "registration_cert" }],
        x5c: ["wrpac", "ca"],
      }),
    );
  });

  it("requires the Lists of Trusted Entities", async () => {
    await expect(evaluateIssuerTrust(ISSUER_URL)).rejects.toThrow(
      EudiTrustError,
    );
    expect(fetchMetadata).not.toHaveBeenCalled();
  });

  it("retains the policy from the signed JWT even when the SDK strips it", async () => {
    const policy = {
      policy_data: { policy_type: "no_policy" },
      policy_uri: "urn:example:policy",
    };
    jest.mocked(evaluateWrpTrust).mockResolvedValueOnce({
      wrpac,
      wrpacPath: [],
      wrprc: {
        ...wrprc,
        entitlements: [WRP_ENTITLEMENTS.PUB_EAA_PROVIDER],
        provides_attestations: [
          {
            format: "mso_mdoc",
            meta: { doctype_value: "org.iso.18013.5.1.mDL" },
          },
        ],
      },
    });
    jest.mocked(decode).mockReturnValueOnce({
      payload: {
        credential_configurations_supported: {
          mso_mdoc_mDL: {
            credential_metadata: { embedded_disclosure_policy: policy },
          },
        },
      },
      protectedHeader: {},
    });
    const { issuerConf } = await evaluateIssuerTrust(ISSUER_URL, { lotes });
    expect(
      issuerConf.credential_configurations_supported.mso_mdoc_mDL,
    ).toMatchObject({
      attestationKind: "pub-eaa",
      embedded_disclosure_policy: policy,
    });
  });

  it("rejects invalid signed metadata", async () => {
    jest
      .mocked(fetchMetadata)
      .mockRejectedValue(new ValidationError("Invalid typ"));

    await expect(evaluateIssuerTrust(ISSUER_URL, { lotes })).rejects.toThrow(
      "Invalid signed Credential Issuer metadata",
    );
  });

  it("rejects an Issuer registered for none of its credential configurations", async () => {
    jest.mocked(evaluateWrpTrust).mockResolvedValue({
      wrpac,
      wrpacPath: [],
      wrprc: { ...wrprc, provides_attestations: [] },
    });

    await expect(evaluateIssuerTrust(ISSUER_URL, { lotes })).rejects.toThrow(
      "The Issuer is not registered to provide any of its credential configurations",
    );
  });
});
