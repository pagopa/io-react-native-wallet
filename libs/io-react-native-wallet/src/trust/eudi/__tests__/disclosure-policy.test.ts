import {
  evaluateDisclosurePolicy,
  resolveDisclosurePolicy,
} from "../disclosure-policy";

const verifier = {
  intermediated: true,
  relyingParty: {
    entitlements: ["urn:example:bank"],
    identifier: "rp",
    legalName: "Example",
    name: "Example",
  },
  unregisteredRequests: [],
  wrpacPath: [],
};
const policy_uri = "https://issuer.example/policy";
const policy = resolveDisclosurePolicy({
  policy_data: {
    authorized_parties: [{ identifier: "rp" }],
    extensions: [
      {
        id: "it-wallet-attribute-rule",
        path: ["address", "street"],
        rule: {
          authorized_parties: [{ identifier: "other" }],
          policy_type: "authorized_rp_only",
        },
      },
    ],
    policy_type: "authorized_rp_only",
  },
  policy_uri,
});

describe("embedded disclosure policies", () => {
  it("resolves only an exact locally available policy", () => {
    expect(resolveDisclosurePolicy({ policy_uri }, [policy])).toEqual(policy);
    expect(() =>
      resolveDisclosurePolicy({ policy_uri: `${policy_uri}/v2` }, [policy]),
    ).toThrow("unresolved");
  });

  it("matches the registered party and independently evaluates nested attributes", () => {
    expect(
      evaluateDisclosurePolicy(policy, verifier, [
        ["address", "street"],
        ["address", "city"],
      ]),
    ).toEqual({
      credentialAllowed: true,
      deniedPaths: [["address", "street"]],
    });
  });

  it("does not lose a nested restriction when the entire address is requested", () => {
    expect(
      evaluateDisclosurePolicy(policy, verifier, [["address"]]).deniedPaths,
    ).toEqual([["address"]]);
  });

  it("matches exact entitlement URIs and does not grant access based on a subject DN", () => {
    const evaluate = (entitlement_uri: string) =>
      evaluateDisclosurePolicy(
        resolveDisclosurePolicy({
          policy_data: {
            authorized_parties: [{ entitlement_uri, subject_dn: "CN=Example" }],
            policy_type: "authorized_rp_only",
          },
          policy_uri,
        }),
        verifier,
        [],
      ).credentialAllowed;
    expect(evaluate("urn:example:bank")).toBe(true);
    expect(evaluate("urn:example:BANK")).toBe(false);
  });
});
