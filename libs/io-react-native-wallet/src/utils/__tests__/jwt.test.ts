import { verify } from "@pagopa/io-react-native-jwt";

import { JWT_CLOCK_TOLERANCE_SECONDS, verifyJwt } from "../jwt";

jest.mock("@pagopa/io-react-native-jwt", () => ({
  ...jest.requireActual("@pagopa/io-react-native-jwt"),
  verify: jest.fn(),
}));

const verifyMock = verify as jest.MockedFunction<typeof verify>;
const jwk = { kty: "EC" };

describe("verifyJwt", () => {
  beforeEach(() => verifyMock.mockClear());

  it("applies the default clock tolerance", async () => {
    await verifyJwt("token", jwk, { issuer: "iss" });
    expect(verifyMock).toHaveBeenCalledWith("token", jwk, {
      clockTolerance: JWT_CLOCK_TOLERANCE_SECONDS,
      issuer: "iss",
    });
  });

  it("keeps an explicitly provided clock tolerance", async () => {
    await verifyJwt("token", jwk, { clockTolerance: 5 });
    expect(verifyMock).toHaveBeenCalledWith("token", jwk, {
      clockTolerance: 5,
    });
  });

  it("falls back to the default when clock tolerance is undefined", async () => {
    await verifyJwt("token", jwk, { clockTolerance: undefined });
    expect(verifyMock).toHaveBeenCalledWith("token", jwk, {
      clockTolerance: JWT_CLOCK_TOLERANCE_SECONDS,
    });
  });
});
