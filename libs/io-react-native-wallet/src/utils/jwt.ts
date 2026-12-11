import { verify as verifyJwtLib } from "@pagopa/io-react-native-jwt";

/**
 * Default clock skew tolerance (in seconds) applied to time-based JWT claims (`exp`, `nbf`, `iat`).
 * It mitigates verification failures caused by small differences between
 * the device clock and the clock of the entity that issued the token.
 */
export const JWT_CLOCK_TOLERANCE_SECONDS = 60;

/**
 * Verify a JWT signature and its claims, applying {@link JWT_CLOCK_TOLERANCE_SECONDS}
 * as clock tolerance unless a different `clockTolerance` is explicitly provided.
 */
export const verifyJwt = (
  ...[token, keys, options]: Parameters<typeof verifyJwtLib>
): ReturnType<typeof verifyJwtLib> =>
  verifyJwtLib(token, keys, {
    ...options,
    clockTolerance: options?.clockTolerance ?? JWT_CLOCK_TOLERANCE_SECONDS,
  });
