import { isExpoJwtError } from "..";

describe("isExpoJwtError", () => {
  it("should recognize errors with a native module code", () => {
    expect(
      isExpoJwtError(
        Object.assign(new Error("Unable to verify"), { code: "VERIFY_FAILED" }),
      ),
    ).toBe(true);
  });

  it("should reject other errors and plain objects", () => {
    expect(isExpoJwtError(new Error("unexpected failure"))).toBe(false);
    expect(
      isExpoJwtError(Object.assign(new Error("other"), { code: "OTHER" })),
    ).toBe(false);
    expect(
      isExpoJwtError({ code: "VERIFY_FAILED", message: "Unable to verify" }),
    ).toBe(false);
  });
});
