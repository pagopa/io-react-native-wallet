import { isJwtError } from "..";

describe("isJwtError", () => {
  it("should recognize errors with a native module code", () => {
    expect(
      isJwtError(
        Object.assign(new Error("Unable to verify"), { code: "VERIFY_FAILED" }),
      ),
    ).toBe(true);
  });

  it("should reject other errors and plain objects", () => {
    expect(isJwtError(new Error("unexpected failure"))).toBe(false);
    expect(
      isJwtError(Object.assign(new Error("other"), { code: "OTHER" })),
    ).toBe(false);
    expect(
      isJwtError({ code: "VERIFY_FAILED", message: "Unable to verify" }),
    ).toBe(false);
  });
});
