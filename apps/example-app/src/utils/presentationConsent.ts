import {
  type CredentialIssuance,
  type RemotePresentation,
  Trust,
} from "@pagopa/io-react-native-wallet";
import { Alert } from "react-native";

import type { CredentialResult } from "../store/types";

const disclosureDetails = (
  verifier: RemotePresentation.VerifierTrust | undefined,
  selected: CredentialIssuance.EvaluatedDcqlQuery,
  stored: CredentialResult[],
) => {
  const warnings: string[] = [];
  const details: string[] = [];
  for (const item of selected) {
    const type = "vct" in item ? item.vct : item.doctype;
    const paths = item.requiredDisclosures.map(
      ({ name, namespace, path }) =>
        path ?? (namespace ? [namespace, name] : [name]),
    );
    details.push(`${type}: ${paths.map((path) => path.join(".")).join(", ")}`);
    const policy = stored.find(
      ({ credential }) => credential === item.credential,
    )?.disclosurePolicy;
    if (!policy) continue;
    if (!verifier)
      throw new Error(
        "EUDI verifier trust is required by the credential policy",
      );
    const { credentialAllowed, deniedPaths, infoUrl } =
      Trust.evaluateDisclosurePolicy(policy, verifier, paths);
    if (!credentialAllowed)
      warnings.push(`The issuer policy does not allow sharing ${type}.`);
    for (const path of deniedPaths) {
      warnings.push(
        `The issuer policy does not allow sharing ${type}: ${path.join(".")}.`,
      );
    }
    if (credentialAllowed && !deniedPaths.length)
      details.push("Issuer policy satisfied.");
    if (infoUrl) details.push(infoUrl);
  }
  return { details, warnings };
};

export const confirmDisclosure = async (
  verifier: RemotePresentation.VerifierTrust | undefined,
  selected: CredentialIssuance.EvaluatedDcqlQuery,
  stored: CredentialResult[],
): Promise<boolean> => {
  const { details, warnings } = disclosureDetails(verifier, selected, stored);
  if (!verifier) return true;
  const { relyingParty, unregisteredRequests } = verifier;
  for (const request of unregisteredRequests) {
    warnings.push(
      `Outside registered scope: ${request.type ?? request.credentialQueryId} ${request.path?.join(".") ?? ""}`,
    );
  }
  const message = [
    relyingParty.legalName,
    relyingParty.name,
    relyingParty.serviceDescription?.[0]?.value,
    relyingParty.purpose?.[0]?.value ?? relyingParty.intendedUseId,
    ...details,
    ...warnings,
  ]
    .filter(Boolean)
    .join("\n");

  return new Promise((resolve) => {
    Alert.alert(
      warnings.length ? "Review disclosure warnings" : "Share credentials?",
      message,
      [
        { onPress: () => resolve(false), style: "cancel", text: "Cancel" },
        {
          onPress: () => resolve(true),
          text: warnings.length ? "Share anyway" : "Share",
        },
      ],
      { cancelable: false },
    );
  });
};
