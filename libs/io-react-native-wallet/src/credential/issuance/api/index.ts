import { type EvaluateIssuerTrustApi } from "./01-evaluate-issuer-trust";
import { type StartUserAuthorizationApi } from "./02-start-user-authorization";
import { type CompleteUserAuthorizationApi } from "./03-complete-user-authorization";
import { type AuthorizeAccessApi } from "./04-authorize-access";
import { type ObtainCredentialApi } from "./05-obtain-credential";
import { type VerifyAndParseCredentialApi } from "./06-verify-and-parse-credential";
import { type SendNotificationApi } from "./07-send-notification";
import { type MRTDPoPApi } from "./mrtd-pop";

export interface IssuanceApi
  extends AuthorizeAccessApi,
    CompleteUserAuthorizationApi,
    EvaluateIssuerTrustApi,
    ObtainCredentialApi,
    SendNotificationApi,
    StartUserAuthorizationApi,
    VerifyAndParseCredentialApi {
  MRTDPoP: MRTDPoPApi;
}

export type { EvaluatedDcqlQuery } from "./03-complete-user-authorization";
export type { IssuerConfig } from "./IssuerConfig";
export type * as MRTDPoP from "./mrtd-pop";
export type * from "./types";
