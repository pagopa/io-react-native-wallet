import {
  type CredentialIssuance,
  type RemotePresentation,
  Trust,
} from "@pagopa/io-react-native-wallet";
import { Alert } from "react-native";

import type { CredentialResult } from "../../store/types";

import { confirmDisclosure } from "../presentationConsent";

jest.mock("@pagopa/io-react-native-wallet", () => ({
  Trust: { evaluateDisclosurePolicy: jest.fn() },
}));

const verifier: RemotePresentation.VerifierTrust = {
  intermediated: false,
  relyingParty: {
    entitlements: [],
    identifier: "rp",
    legalName: "Example bank",
    name: "Bank",
    purpose: [{ lang: "en", value: "Open account" }],
  },
  unregisteredRequests: [
    { credentialQueryId: "id", format: "dc+sd-jwt", path: ["name"] },
  ],
  wrpacPath: [],
};
const selected = [
  {
    credential: "selected",
    requiredDisclosures: [{ name: "name", value: "test" }],
    vct: "urn:example:credential",
  },
] as CredentialIssuance.EvaluatedDcqlQuery;

describe("EUDI presentation consent", () => {
  afterEach(() => jest.restoreAllMocks());

  it("shows overasking and allows cancellation before sharing", async () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const pending = confirmDisclosure(verifier, selected, []);
    const [, message, buttons] = alert.mock.calls[0] ?? [];
    expect(message).toContain("Example bank");
    expect(message).toContain("Open account");
    expect(message).toContain("Outside registered scope: id name");
    buttons?.find(({ style }) => style === "cancel")?.onPress?.();
    await expect(pending).resolves.toBe(false);
  });

  it("requires explicit approval for a negative attribute policy result", async () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    jest.mocked(Trust.evaluateDisclosurePolicy).mockReturnValue({
      credentialAllowed: true,
      deniedPaths: [["name"]],
      infoUrl: undefined,
    });
    const pending = confirmDisclosure(
      { ...verifier, unregisteredRequests: [] },
      selected,
      [
        {
          credential: "selected",
          disclosurePolicy: { policy_uri: "urn:example:policy" },
        } as CredentialResult,
      ],
    );
    const [, message, buttons] = alert.mock.calls[0] ?? [];
    expect(message).toContain(
      "does not allow sharing urn:example:credential: name",
    );
    buttons?.find(({ text }) => text === "Share anyway")?.onPress?.();
    await expect(pending).resolves.toBe(true);
  });
});
