import type { LoTEs } from "../../../trust/eudi";
import type { Signer } from "../../../utils/crypto";
import type { IssuerConfig } from "./IssuerConfig";
import type { ParsedCredential } from "./types";

export interface VerifyAndParseCredentialApi {
  /**
   * Verify and parse an encoded credential.
   * @since 1.0.0
   *
   * @param issuerConf The Issuer configuration returned by {@link evaluateIssuerTrust}
   * @param credential The encoded credential returned by {@link obtainCredential}
   * @param credentialConfigurationId The credential configuration ID that defines the provided credential
   * @param context.credentialSigner The signer used to obtain the credential in {@link obtainCredential}
   * @param context.ignoreMissingAttributes Skip error when attributes declared in the issuer configuration are not found within disclosures
   * @param context.includeUndefinedAttributes Include attributes not explicitly declared in the issuer configuration
   * @param context.validateCertificateChain Validate the certificate chain of the credential against the provided `x509CertRoot`. Always performed for mdoc credentials
   * @param context.lotes The Lists of Trusted Entities used to validate the credential signer certificate chain.
   *   Required from v1.5.0 onwards, where it replaces `x509CertRoot`
   * @param x509CertRoot The root certificate used to validate the credential signer certificate chain (until v1.5.0)
   * @returns A parsed credential with attributes in plain value, the expiration and issuance date of the credential
   * @throws {IoWalletError} If the credential signature is not verified with the Issuer key set
   * @throws {IoWalletError} If the credential is not bound to the provided user key
   * @throws {IoWalletError} If the credential data fail to parse
   */
  verifyAndParseCredential(
    issuerConf: IssuerConfig,
    credential: string,
    credentialConfigurationId: string,
    context: {
      credentialSigner: Signer;
      /**
       * Do not throw an error when an attribute is not found within disclosures.
       */
      ignoreMissingAttributes?: boolean;
      /**
       * Include attributes that are not explicitly mapped in the issuer configuration.
       */
      includeUndefinedAttributes?: boolean;
      /**
       * The Lists of Trusted Entities, used from v1.5.0 onwards to validate the credential signer.
       */
      lotes?: LoTEs;
      /**
       * Validate the certificate chain of the credential against the provided `x509CertRoot`.
       */
      validateCertificateChain?: boolean;
      /** For PuB-EAAs, establish the provider and signer qualification against the validated Member State Trusted List. */
      verifyPubEaaQualification?: (params: {
        chain: string[];
        credentialConfigurationId: string;
        issuer: string;
        trustAnchor: string;
      }) => Promise<boolean>;
    },
    x509CertRoot?: string,
  ): Promise<{
    expiration: Date;
    issuedAt: Date | undefined;
    parsedCredential: ParsedCredential;
  }>;
}
