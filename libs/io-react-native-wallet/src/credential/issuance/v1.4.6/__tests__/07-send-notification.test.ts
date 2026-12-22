import type { IssuerConfig } from "../../api";

import { sendNotification } from "../07-send-notification";
import { createMockSigner } from "../../../../utils/__fixtures__/signer";
import {
  IssuerResponseError,
  IssuerResponseErrorCodes,
  ValidationFailed,
} from "../../../../utils/errors";

const issuerConf = {
  notification_endpoint: "https://issuer.example/notification",
} as unknown as IssuerConfig;

const callNotification = (appFetch: jest.Mock, conf = issuerConf) =>
  sendNotification(
    conf,
    { access_token: "access-token" },
    { event: "credential_accepted", notificationId: "notification-1" },
    { appFetch, dPopSigner: createMockSigner() },
  );

describe("sendNotification", () => {
  it("sends the notification to the Notification Endpoint", async () => {
    const appFetch = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(callNotification(appFetch)).resolves.toBeUndefined();

    const [url, { body, headers }] = appFetch.mock.lastCall;
    expect(url).toBe("https://issuer.example/notification");
    expect(JSON.parse(body)).toEqual({
      event: "credential_accepted",
      notification_id: "notification-1",
    });
    expect(headers).toEqual(
      expect.objectContaining({
        Authorization: "DPoP access-token",
        DPoP: expect.any(String),
      }),
    );
  });

  it("throws NotificationFailed when the Notification Endpoint returns an error", async () => {
    const appFetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_notification_id" }), {
        headers: { "content-type": "application/json" },
        status: 400,
      }),
    );

    const error = await callNotification(appFetch).catch((e) => e);
    expect(error).toBeInstanceOf(IssuerResponseError);
    expect(error).toMatchObject({
      code: IssuerResponseErrorCodes.NotificationFailed,
      reason: { error: "invalid_notification_id" },
      statusCode: 400,
    });
  });

  it("throws ValidationFailed when the Credential Issuer has no Notification Endpoint", async () => {
    const appFetch = jest.fn();

    await expect(
      callNotification(appFetch, {
        ...issuerConf,
        notification_endpoint: undefined,
      }),
    ).rejects.toBeInstanceOf(ValidationFailed);
    expect(appFetch).not.toHaveBeenCalled();
  });
});
