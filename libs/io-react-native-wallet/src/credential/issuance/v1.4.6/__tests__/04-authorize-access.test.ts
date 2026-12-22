import type { IssuerConfig } from "../../api";

import { refreshAccessToken } from "../04-authorize-access";
import { createMockSigner } from "../../../../utils/__fixtures__/signer";
import {
  IssuerResponseError,
  IssuerResponseErrorCodes,
} from "../../../../utils/errors";

const issuerConf = {
  credential_issuer: "https://issuer.example",
  token_endpoint: "https://issuer.example/token",
} as unknown as IssuerConfig;

const mockWia =
  "eyJ0eXAiOiJvYXV0aC1jbGllbnQtYXR0ZXN0YXRpb24rand0IiwiYWxnIjoiRVMyNTYiLCJraWQiOiJjbkRpRW0zNldjdEVnSnBwNUJfazNtdzdkZ2hrNzlNc3FfbHdWT3V4aG5NIn0.eyJpc3MiOiJodHRwczovL2lvLWQtd2FsbGV0LWl0LmF6dXJld2Vic2l0ZXMubmV0Iiwic3ViIjoiNG9oUGdVWFFJQS1MdmxxNFh4ZkZkSTdWRzVkU20xWW83NHo0UWtZeU1DbyIsImFhbCI6Imh0dHBzOi8vaW8tZC13YWxsZXQtaXQuYXp1cmV3ZWJzaXRlcy5uZXQvTG9BL2Jhc2ljIiwiY25mIjp7Imp3ayI6eyJjcnYiOiJQLTI1NiIsImt0eSI6IkVDIiwieCI6InVDZ0tnRzk5MFg2QkxBTmM4dkpqV1hHcW9DZ3ltTi1JeUU4bkNwRHFibnciLCJ5IjoiVGVIdGNXX1l2aXNFaGxiemVJMGZVRXhXNjNUZlBWc3Q2Q2NmWHA0STdjSSIsImtpZCI6IjRvaFBnVVhRSUEtTHZscTRYeGZGZEk3Vkc1ZFNtMVlvNzR6NFFrWXlNQ28ifX0sIndhbGxldF9saW5rIjoiaHR0cHM6Ly93YWxsZXQuaW8ucGFnb3BhLml0Iiwid2FsbGV0X25hbWUiOiJJVCBXYWxsZXQiLCJpYXQiOjE3MTkzMDMzODEsImV4cCI6MTcxOTMwNjk4MX0.Ocrc7dRxbz6ZeWvvvTY_NOWIkrlHu6PQ0bkTNAtXisuxl8HaSfEpr21n39sA1IfpmbBgN782bIQ4NlNnRIhq-A";

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

const callRefresh = (appFetch: jest.Mock) =>
  refreshAccessToken(issuerConf, "refresh-token", {
    appFetch,
    dPopSigner: createMockSigner(),
    walletInstanceAttestation: mockWia,
    wiaSigner: createMockSigner(),
  });

describe("refreshAccessToken", () => {
  it("sends the refresh_token grant and returns the new tokens", async () => {
    const appFetch = jest.fn().mockResolvedValueOnce(
      jsonResponse(
        {
          access_token: "new-access-token",
          expires_in: 3600,
          refresh_token: "new-refresh-token",
          token_type: "DPoP",
        },
        200,
      ),
    );

    await expect(callRefresh(appFetch)).resolves.toEqual({
      accessToken: {
        access_token: "new-access-token",
        expires_in: 3600,
        refresh_token: "new-refresh-token",
        token_type: "DPoP",
      },
    });

    const [url, { body, headers }] = appFetch.mock.lastCall;
    expect(url).toBe("https://issuer.example/token");
    expect(Object.fromEntries(new URLSearchParams(body))).toEqual({
      grant_type: "refresh_token",
      refresh_token: "refresh-token",
    });
    expect(headers).toEqual(
      expect.objectContaining({
        DPoP: expect.any(String),
        "OAuth-Client-Attestation": mockWia,
        "OAuth-Client-Attestation-PoP": expect.any(String),
      }),
    );
  });

  it("throws RefreshTokenFailed when the Refresh Token is invalid", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));

    const error = await callRefresh(appFetch).catch((e) => e);
    expect(error).toBeInstanceOf(IssuerResponseError);
    expect(error).toMatchObject({
      code: IssuerResponseErrorCodes.RefreshTokenFailed,
      reason: { error: "invalid_grant" },
      statusCode: 400,
    });
  });
});
