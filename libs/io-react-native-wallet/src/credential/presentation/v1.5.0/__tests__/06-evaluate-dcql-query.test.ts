import { evaluateDcqlQuery } from "../06-evaluate-dcql-query";
import { pid1_3 } from "../../../../sd-jwt/__fixtures__/sd-jwt";
import { createMockSigner } from "../../../../utils/__fixtures__/signer";

it("retains the selected credential, signer and nested disclosure path for duplicate types", async () => {
  const signer = createMockSigner();
  const result = await evaluateDcqlQuery(
    {
      credentials: [
        {
          claims: [{ path: ["place_of_birth", "locality"] }],
          format: "dc+sd-jwt",
          id: "pid",
          meta: { vct_values: ["urn:it-wallet:pid:1.3.3"] },
        },
      ],
    },
    [
      [signer, pid1_3],
      [createMockSigner(), `${pid1_3.split("~")[0]}~`],
    ],
  );
  expect(result[0]?.signer).toBe(signer);
  expect(result[0]?.credential).toBe(pid1_3);
  expect(result[0]?.requiredDisclosures[0]?.path).toEqual([
    "place_of_birth",
    "locality",
  ]);
});
