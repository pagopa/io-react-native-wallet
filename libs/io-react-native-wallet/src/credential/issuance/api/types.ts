import * as z from "zod";

export type AuthorizationDetail = z.infer<typeof AuthorizationDetail>;

export type CredentialFormat = "dc+sd-jwt" | "mso_mdoc";

/**
 * Event sent to the Notification Endpoint to inform the Credential Issuer about the outcome of the issuance:
 * - `credential_accepted`: the credential was successfully stored in the Wallet
 * - `credential_deleted`: the issuance was unsuccessful because of a User action
 * - `credential_failure`: any other unsuccessful case
 */
export type NotificationEvent =
  | "credential_accepted"
  | "credential_deleted"
  | "credential_failure";

/**
 * Result of a Credential Request, which can be:
 * - `immediate`: the credentials were issued, along with an optional `notificationId` to use with the Notification Endpoint
 * - `deferred`: the credentials are not ready yet and must be requested to the Deferred Endpoint with the `transactionId`, waiting at least `interval` seconds
 */
export type ObtainCredentialResult =
  | {
      credentials: { credential: string; format: CredentialFormat }[];
      notificationId?: string;
      type: "immediate";
    }
  | {
      interval: number;
      transactionId: string;
      type: "deferred";
    };

// The credential as a collection of attributes in plain value
export type ParsedCredential = Record<
  string,
  {
    name:
      | /* if i18n is provided */ Record<
          string /* locale */,
          string /* value */
        >
      | /* if no i18n is provided */ string
      | undefined; // Add undefined as a possible value for the name property
    value: unknown;
  }
>;

export const AuthorizationDetail = z.object({
  credential_configuration_id: z.string(),
  credential_identifiers: z.array(z.string()),
  type: z.literal("openid_credential"),
});

export type TokenResponse = z.infer<typeof TokenResponse>;
export const TokenResponse = z.object({
  access_token: z.string(),
  authorization_details: z.array(AuthorizationDetail),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  token_type: z.string(),
});

/**
 * Token Response obtained with a Refresh Token. Unlike {@link TokenResponse}, it may not contain `authorization_details`.
 */
export type RefreshTokenResponse = z.infer<typeof RefreshTokenResponse>;
export const RefreshTokenResponse = TokenResponse.partial({
  authorization_details: true,
});
