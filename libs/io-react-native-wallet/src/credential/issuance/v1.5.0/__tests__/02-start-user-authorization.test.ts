import { decode } from "@pagopa/expo-jwt";

import type { IssuerConfig } from "../../api";

import { startUserAuthorization } from "../02-start-user-authorization";
import { createMockSigner } from "../../../../utils/__fixtures__/signer";

const mockIssuerConf = {
  credential_configurations_supported: {
    dc_sd_jwt_mDL: { scope: "mDL" },
    dc_sd_jwt_TS: { scope: "TS" },
    mso_mdoc_mDL: { scope: "mDL" },
  },
  credential_issuer: "https://issuer.example",
  pushed_authorization_request_endpoint: "https://issuer.example/par",
} as unknown as IssuerConfig;

const createMockFetch = () =>
  jest.fn().mockResolvedValue({
    json: jest.fn().mockResolvedValue({
      expires_in: 60,
      request_uri: "urn:ietf:params:oauth:request_uri:123456",
    }),
    status: 201,
  });

const mockWia =
  "eyJ0eXAiOiJvYXV0aC1jbGllbnQtYXR0ZXN0YXRpb24rand0IiwiYWxnIjoiRVMyNTYiLCJraWQiOiJjbkRpRW0zNldjdEVnSnBwNUJfazNtdzdkZ2hrNzlNc3FfbHdWT3V4aG5NIn0.eyJpc3MiOiJodHRwczovL2lvLWQtd2FsbGV0LWl0LmF6dXJld2Vic2l0ZXMubmV0Iiwic3ViIjoiNG9oUGdVWFFJQS1MdmxxNFh4ZkZkSTdWRzVkU20xWW83NHo0UWtZeU1DbyIsImFhbCI6Imh0dHBzOi8vaW8tZC13YWxsZXQtaXQuYXp1cmV3ZWJzaXRlcy5uZXQvTG9BL2Jhc2ljIiwiY25mIjp7Imp3ayI6eyJjcnYiOiJQLTI1NiIsImt0eSI6IkVDIiwieCI6InVDZ0tnRzk5MFg2QkxBTmM4dkpqV1hHcW9DZ3ltTi1JeUU4bkNwRHFibnciLCJ5IjoiVGVIdGNXX1l2aXNFaGxiemVJMGZVRXhXNjNUZlBWc3Q2Q2NmWHA0STdjSSIsImtpZCI6IjRvaFBnVVhRSUEtTHZscTRYeGZGZEk3Vkc1ZFNtMVlvNzR6NFFrWXlNQ28ifX0sIndhbGxldF9saW5rIjoiaHR0cHM6Ly93YWxsZXQuaW8ucGFnb3BhLml0Iiwid2FsbGV0X25hbWUiOiJJVCBXYWxsZXQiLCJpYXQiOjE3MTkzMDMzODEsImV4cCI6MTcxOTMwNjk4MX0.Ocrc7dRxbz6ZeWvvvTY_NOWIkrlHu6PQ0bkTNAtXisuxl8HaSfEpr21n39sA1IfpmbBgN782bIQ4NlNnRIhq-A";

const extractParPayloadFromMock = (mock: jest.Mock) => {
  const [, { body }] = mock.mock.lastCall;
  const parPayload = new URLSearchParams(body).get("request");
  if (!parPayload) return {};
  return decode(parPayload).payload;
};

const startAuthorization = (credentialIds: string[], scope?: string) => {
  const mockFetch = createMockFetch();
  const result = startUserAuthorization(
    mockIssuerConf,
    credentialIds,
    { proofType: "none" },
    {
      appFetch: mockFetch,
      redirectUri: "https://redirect",
      scope,
      walletInstanceAttestation: mockWia,
      wiaSigner: createMockSigner(),
    },
  );
  return { mockFetch, result };
};

describe("startUserAuthorization", () => {
  it("uses the scopes of the requested credential configurations when no scope is provided", async () => {
    const { mockFetch, result } = startAuthorization([
      "dc_sd_jwt_mDL",
      "mso_mdoc_mDL",
      "dc_sd_jwt_TS",
    ]);
    await result;

    expect(extractParPayloadFromMock(mockFetch)).toMatchObject({
      scope: "mDL TS",
    });
  });

  it("forwards the provided scope", async () => {
    const { mockFetch, result } = startAuthorization(
      ["dc_sd_jwt_mDL"],
      "offer_scope",
    );
    await result;

    expect(extractParPayloadFromMock(mockFetch)).toMatchObject({
      scope: "offer_scope",
    });
  });
});
