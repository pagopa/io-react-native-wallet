import type { IssuanceApi } from "../api";

import { EudiTrustError } from "../../../trust/common/errors";
import { isPidType, validateAttestationChain } from "../../../trust/eudi";
import { IoWalletError } from "../../../utils/errors";
import { Logger, LogLevel } from "../../../utils/logging";
import { verifyAndParseCredentialMDoc } from "../common/06-verify-and-parse-credential.mdoc";
import { verifyAndParseCredentialSdJwt } from "../common/06-verify-and-parse-credential.sdjwt";

/**
 * Verify and parse the credential. The credential signer certificate chain is validated
 * against the List of Trusted Entities that applies to the credential type (PID or PuB-EAA).
 */
export const verifyAndParseCredential: IssuanceApi["verifyAndParseCredential"] =
  async (issuerConf, credential, credentialConfigurationId, context) => {
    const credentialConfig =
      issuerConf.credential_configurations_supported[credentialConfigurationId];

    if (!credentialConfig) {
      throw new IoWalletError(
        `Missing credential configuration for ${credentialConfigurationId}`,
      );
    }

    const { lotes } = context;

    if (!lotes) {
      throw new EudiTrustError(
        "The Lists of Trusted Entities are required to verify the credential",
      );
    }

    const isPid = isPidType(
      credentialConfig.format === "dc+sd-jwt"
        ? credentialConfig.vct
        : credentialConfig.doctype,
    );
    if (!isPid && credentialConfig.attestationKind !== "pub-eaa") {
      throw new EudiTrustError("Missing or unsupported EAA trust profile");
    }

    const verifyCertificateChain = async (chain: string[]) => {
      const trustAnchor = await validateAttestationChain(
        chain,
        isPid ? "pid" : "pub-eaa",
        lotes,
      );
      if (
        !isPid &&
        !(await context.verifyPubEaaQualification?.({
          chain,
          credentialConfigurationId,
          issuer: issuerConf.credential_issuer,
          trustAnchor,
        }))
      ) {
        throw new EudiTrustError(
          "PuB-EAA qualification requires a validated Member State Trusted List",
        );
      }
    };

    switch (credentialConfig.format) {
      case "dc+sd-jwt": {
        Logger.log(LogLevel.DEBUG, "Parsing credential in dc+sd-jwt format");
        return verifyAndParseCredentialSdJwt(
          issuerConf,
          credential,
          credentialConfigurationId,
          context,
          verifyCertificateChain,
        );
      }
      case "mso_mdoc": {
        Logger.log(LogLevel.DEBUG, "Parsing credential in mso_mdoc format");
        return verifyAndParseCredentialMDoc(
          issuerConf,
          credential,
          credentialConfigurationId,
          context,
          verifyCertificateChain,
        );
      }

      default: {
        const message = `Unsupported credential format: ${(credentialConfig as { format: string }).format}`;
        Logger.log(LogLevel.ERROR, message);
        throw new IoWalletError(message);
      }
    }
  };
