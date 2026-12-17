import { WalletInstance as WalletInstanceV1_0_0 } from "../../v1.0.0";
import { WalletInstance as WalletInstanceV1_4_6 } from "../../v1.4.6";

const protocols = [
  ["1.0.0", WalletInstanceV1_0_0],
  ["1.4.6", WalletInstanceV1_4_6],
] as const;

describe.each(protocols)("WalletInstance %s", (_version, walletInstance) => {
  test.each([false, true])(
    "sends the nonce and keeps is_renewal=%s",
    async (isRenewal) => {
      const requests: { init?: RequestInit; url: string }[] = [];
      const getAttestation = jest.fn().mockResolvedValue("key-attestation");
      const appFetch: typeof fetch = async (input, init) => {
        const url = String(input);
        requests.push({ init, url });

        if (url.endsWith("/nonce")) {
          return new Response(JSON.stringify({ nonce: "registration-nonce" }), {
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(null, { status: 204 });
      };

      await walletInstance.createWalletInstance({
        appFetch,
        integrityContext: {
          getAttestation,
          getHardwareKeyTag: () => "hardware-key-tag",
          getHardwareSignatureWithAuthData: async () => ({
            authenticatorData: "",
            signature: "",
          }),
        },
        isRenewal,
        walletProviderBaseUrl: "https://wallet-provider.example",
      });

      const request = requests.find(({ url }) =>
        url.endsWith("/wallet-instances"),
      );
      expect(request).toBeDefined();
      expect(request?.init?.method?.toUpperCase()).toBe("POST");

      const requestBody = JSON.parse(String(request?.init?.body));

      expect(getAttestation).toHaveBeenCalledWith("registration-nonce");
      expect(requestBody).toStrictEqual({
        hardware_key_tag: "hardware-key-tag",
        is_renewal: isRenewal,
        key_attestation: "key-attestation",
        nonce: "registration-nonce",
      });
      expect(requestBody).not.toHaveProperty("challenge");
    },
  );
});
