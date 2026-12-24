import { createES256Signer } from "../callbacks";
import { isSigningKey, JWKS, WalletPublicJWK } from "../jwk";

describe("wallet JWK validation", () => {
  const ec = { crv: "P-256", kid: "ec", kty: "EC", x: "x", y: "y" };
  const rsa = { e: "AQAB", kid: "rsa", kty: "RSA", n: "n" };

  it("accepts mixed key sets but only uses supported public keys", () => {
    const { keys } = JWKS.parse({ keys: [ec, rsa, { kty: "OKP" }] });
    expect(
      keys.filter((key) => WalletPublicJWK.safeParse(key).success),
    ).toEqual([ec, rsa]);
  });

  it("requires the public parameters of each key family", () => {
    expect(WalletPublicJWK.safeParse({ ...ec, y: undefined }).success).toBe(
      false,
    );
    expect(WalletPublicJWK.safeParse({ ...rsa, e: undefined }).success).toBe(
      false,
    );
    expect(WalletPublicJWK.safeParse({ ...rsa, n: "" }).success).toBe(false);
  });

  it("strips private parameters from attestation keys but preserves metadata", () => {
    expect(
      WalletPublicJWK.parse({ ...rsa, d: "d", oth: [{ r: "r" }] }),
    ).toEqual(rsa);
  });

  it("requires a P-256 signing key for an ES256 issuance signer", () => {
    expect(createES256Signer(ec).publicJwk).toEqual(ec);
    expect(() => createES256Signer(rsa)).toThrow("ES256");
    expect(() => createES256Signer({ ...ec, crv: "P-384" })).toThrow("ES256");
  });

  it("matches the verification algorithm and respects key usage", () => {
    expect(isSigningKey(rsa, "RS256")).toBe(true);
    expect(isSigningKey(ec, "ES256")).toBe(true);
    expect(isSigningKey(ec, "PS256")).toBe(false);
    expect(isSigningKey({ ...rsa, alg: "PS256" }, "RS256")).toBe(false);
    expect(isSigningKey({ ...ec, use: "enc" }, "ES256")).toBe(false);
  });
});
