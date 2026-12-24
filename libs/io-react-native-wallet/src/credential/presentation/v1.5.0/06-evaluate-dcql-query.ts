import { DcqlError, DcqlQuery } from "dcql";
import { isValiError } from "valibot";

import type { RemotePresentationApi } from "../api";
import type { CredentialPurpose } from "../api/06-evaluate-dcql-query";

import { CredentialsNotFoundError } from "../common/errors";
import {
  extractFailedCredentialsDetails,
  getClaimsFromDcqlMatch,
  getDcqlQueryMatches,
  getPresentationFrameFromDcqlMatch,
} from "../common/utils/dcql";
import * as mdocUtils from "../common/utils/mdoc";
import * as sdJwtUtils from "../common/utils/sd-jwt";

export const evaluateDcqlQuery: RemotePresentationApi["evaluateDcqlQuery"] =
  async (query, credentialsSdJwt, credentialsMdoc = []) => {
    const credentials = (
      await Promise.all([
        sdJwtUtils.mapCredentialsToObj(credentialsSdJwt),
        mdocUtils.mapCredentialsToObj(credentialsMdoc),
      ])
    ).flat();

    try {
      // Validate the query
      const parsedQuery = DcqlQuery.parse(query);
      DcqlQuery.validate(parsedQuery);

      const queryResult = DcqlQuery.query(parsedQuery, credentials);

      if (!queryResult.can_be_satisfied) {
        throw new CredentialsNotFoundError(
          extractFailedCredentialsDetails(queryResult),
        );
      }

      return getDcqlQueryMatches(queryResult).map(([id, match]) => {
        const purposes = queryResult.credential_sets
          ?.filter((set) => set.matching_options?.flat().includes(id))
          ?.map<CredentialPurpose>((credentialSet) => ({
            description: credentialSet.purpose?.toString(),
            required: Boolean(credentialSet.required),
          }));

        const selected = match.valid_credentials[0];
        const original =
          selected &&
          credentials[selected.input_credential_index]?.original_credential;
        if (!original) throw new Error(`Missing matched credential for ${id}`);
        const [signer, credential] = original;
        const matchOutput = selected.meta.output;

        if (matchOutput?.credential_format === "dc+sd-jwt") {
          const { vct } = matchOutput;

          const requiredDisclosures = getClaimsFromDcqlMatch(
            match,
            parsedQuery,
          );
          const presentationFrame = getPresentationFrameFromDcqlMatch(
            match,
            parsedQuery,
          );

          return {
            credential,
            format: matchOutput.credential_format,
            id,
            presentationFrame,
            // When it is a match but no credential_sets are found, the credential is required by default
            // See https://openid.net/specs/openid-4-verifiable-presentations-1_0.html#section-6.4.2
            purposes: purposes ?? [{ required: true }],
            requiredDisclosures,
            signer,
            vct,
          };
        }

        if (matchOutput?.credential_format === "mso_mdoc") {
          const { doctype } = matchOutput;

          const requiredDisclosures = mdocUtils.getClaimsFromDcqlMatch(match);
          const presentationFrame = mdocUtils.getPresentationFrameFromClaims(
            requiredDisclosures,
            doctype,
          );

          return {
            credential,
            doctype,
            format: matchOutput.credential_format,
            id,
            presentationFrame,
            purposes: purposes ?? [{ required: true }],
            requiredDisclosures,
            signer,
          };
        }

        throw new Error(
          `Unsupported credential format: ${matchOutput?.credential_format}`,
        );
      });
    } catch (error) {
      // Invalid DCQL query structure. Remap to `DcqlError` for consistency.
      if (isValiError(error)) {
        throw new DcqlError({
          cause: error.issues,
          code: "PARSE_ERROR",
          message: "Failed to parse the provided DCQL query",
        });
      }

      // Let other errors propagate so they can be caught with `err instanceof DcqlError`
      throw error;
    }
  };
