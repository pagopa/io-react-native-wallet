import { type ItwVersion, Trust } from "@pagopa/io-react-native-wallet";

import type { EnvType } from "../store/types";

import appFetch from "./fetch";

const CREDIMI_LOTE_BASE_URL = "https://lote.credimi.io/lists";

const getCredimiLoTEUrl = (key: string) =>
  `${CREDIMI_LOTE_BASE_URL}/${key}/latest/lote.jades`;

/**
 * URLs of the Lists of Trusted Entities (LoTE) used to evaluate trust with the EUDIW trust model.
 * The test LoTEs are published by Credimi on https://lote.credimi.io.
 * No LoTE is currently published for the EAA and mDL Providers.
 */
export const EUDI_LOTE_URLS: Partial<Record<Trust.LoTEProfile, string>> = {
  [Trust.LoTEProfile.EUPIDProvidersList]: getCredimiLoTEUrl(
    "eu_credimi_pid_trust_registry_infrastructur",
  ),
  [Trust.LoTEProfile.EUPubEAAProvidersList]: getCredimiLoTEUrl(
    "eu_credimi_pub-eaa_trust_registry_infrastru",
  ),
  [Trust.LoTEProfile.EUWalletProvidersList]: getCredimiLoTEUrl(
    "eu_credimi_wallet_trust_registry_infrastruc",
  ),
  [Trust.LoTEProfile.EUWRPACProvidersList]: getCredimiLoTEUrl(
    "eu_credimi_wrpac_trust_registry_infrastruct",
  ),
  [Trust.LoTEProfile.EUWRPRCProvidersList]: getCredimiLoTEUrl(
    "eu_credimi_wrprc_trust_registry_infrastruct",
  ),
};

/**
 * Certificates of the LoTE signers, encoded as base64 DER.
 * In production they are published in the Official Journal of the European Union (OJEU);
 * for the Credimi test LoTEs they are the signers of each list.
 */
export const EUDI_TRUSTED_CERTIFICATES: {
  description: string;
  x509: string;
}[] = [
  {
    description:
      "Credimi PID Trust Registry Infrastructure Trusted List Signer",
    x509:
      "MIICdjCCAhygAwIBAgIUD18jIeuM////itEzYgyGKUU5zmQwCgYIKoZIzj0EAwIwgYkxCz" +
      "AJBgNVBAYTAkVVMTIwMAYDVQQKDClDcmVkaW1pIFBJRCBUcnVzdCBSZWdpc3RyeSBJbmZy" +
      "YXN0cnVjdHVyZTFGMEQGA1UEAww9Q3JlZGltaSBQSUQgVHJ1c3QgUmVnaXN0cnkgSW5mcm" +
      "FzdHJ1Y3R1cmUgVHJ1c3RlZCBMaXN0IFNpZ25lcjAeFw0yNjA4MDMwOTQ3MTdaFw0yNzA4" +
      "MDMwOTQ3MTdaMIGJMQswCQYDVQQGEwJFVTEyMDAGA1UECgwpQ3JlZGltaSBQSUQgVHJ1c3" +
      "QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUxRjBEBgNVBAMMPUNyZWRpbWkgUElEIFRydXN0" +
      "IFJlZ2lzdHJ5IEluZnJhc3RydWN0dXJlIFRydXN0ZWQgTGlzdCBTaWduZXIwWTATBgcqhk" +
      "jOPQIBBggqhkjOPQMBBwNCAAQLjUTu4WW0pbcIK9Ve4O8uWHaONCJ/9UC5Cbee70esNJXH" +
      "eJuPnrvyirCmsIfqMpGj/4fARmvq+BMoa+OQJ7bRo2AwXjAfBgNVHSMEGDAWgBTF/QxSqP" +
      "eNBcXBLzuAPJa96JOIwDAMBgNVHRMBAf8EAjAAMA4GA1UdDwEB/wQEAwIHgDAdBgNVHQ4E" +
      "FgQUxf0MUqj3jQXFwS87gDyWveiTiMAwCgYIKoZIzj0EAwIDSAAwRQIhAJjJU7vrd629VY" +
      "QxLSSEhbIjR8EiR/g2OuAjXgvSnx07AiBI1ErRfPcL1j9LLk0tWv7pYRg4UfqXJQum30Aj" +
      "cKc6dg==",
  },
  {
    description:
      "Credimi Pub-EAA Trust Registry Infrastructure Trusted List Signer",
    x509:
      "MIICgzCCAiqgAwIBAgIUJCKENiyiTwHmign0BOWjrUX/+E8wCgYIKoZIzj0EAwIwgZAxCz" +
      "AJBgNVBAYTAkVVMTYwNAYDVQQKDC1DcmVkaW1pIFB1Yi1FQUEgVHJ1c3QgUmVnaXN0cnkg" +
      "SW5mcmFzdHJ1Y3R1cmUxSTBHBgNVBAMMQENyZWRpbWkgUHViLUVBQSBUcnVzdCBSZWdpc3" +
      "RyeSBJbmZyYXN0cnVjdHVyZSBUcnVzdGVkIExpc3QgU2lnbmUwHhcNMjYwODA0MTMyODQz" +
      "WhcNMjcwODA0MTMyODQzWjCBkDELMAkGA1UEBhMCRVUxNjA0BgNVBAoMLUNyZWRpbWkgUH" +
      "ViLUVBQSBUcnVzdCBSZWdpc3RyeSBJbmZyYXN0cnVjdHVyZTFJMEcGA1UEAwxAQ3JlZGlt" +
      "aSBQdWItRUFBIFRydXN0IFJlZ2lzdHJ5IEluZnJhc3RydWN0dXJlIFRydXN0ZWQgTGlzdC" +
      "BTaWduZTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABABrI/4lOf1oR4gbhPJXv3764xSh" +
      "Hd0vFxyO3wGpQZKn+qgxxGmFaYL+Abd4KG3RewPvJOs+NiStGlyx49kMNC2jYDBeMB8GA1" +
      "UdIwQYMBaAFCtE6+kyq9aqKEbusGLjDQYbIQwFMAwGA1UdEwEB/wQCMAAwDgYDVR0PAQH/" +
      "BAQDAgeAMB0GA1UdDgQWBBQrROvpMqvWqihG7rBi4w0GGyEMBTAKBggqhkjOPQQDAgNHAD" +
      "BEAiAVILY1/GDyMFw1QiYtiVGA2LPcTSpLkXS+w3MXsm+DUgIgLEltLGWx22JJIe4vxmSt" +
      "EgGu7LKOxpWNZ9pmhVHva6o=",
  },
  {
    description:
      "Credimi Wallet Trust Registry Infrastructure Trusted List Signer",
    x509:
      "MIICgjCCAiigAwIBAgIUFF107a1pQGSiR9AJck/5vY9o1FcwCgYIKoZIzj0EAwIwgY8xCz" +
      "AJBgNVBAYTAkVVMTUwMwYDVQQKDCxDcmVkaW1pIFdhbGxldCBUcnVzdCBSZWdpc3RyeSBJ" +
      "bmZyYXN0cnVjdHVyZTFJMEcGA1UEAwxAQ3JlZGltaSBXYWxsZXQgVHJ1c3QgUmVnaXN0cn" +
      "kgSW5mcmFzdHJ1Y3R1cmUgVHJ1c3RlZCBMaXN0IFNpZ25lcjAeFw0yNjA4MDQxMzE5MjBa" +
      "Fw0yNzA4MDQxMzE5MjBaMIGPMQswCQYDVQQGEwJFVTE1MDMGA1UECgwsQ3JlZGltaSBXYW" +
      "xsZXQgVHJ1c3QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUxSTBHBgNVBAMMQENyZWRpbWkg" +
      "V2FsbGV0IFRydXN0IFJlZ2lzdHJ5IEluZnJhc3RydWN0dXJlIFRydXN0ZWQgTGlzdCBTaW" +
      "duZXIwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAAS0SEvENvGzAZCBPxEJl1JUyUKiaTLS" +
      "vqOzwUh3wsqn4QaGbcpKLgm3dlQQ5yrz6Ucx6/JC9jZPYaK0YYryYcmxo2AwXjAfBgNVHS" +
      "MEGDAWgBSaO5PZByTwUTmX9GrH+8nTuSTujDAMBgNVHRMBAf8EAjAAMA4GA1UdDwEB/wQE" +
      "AwIHgDAdBgNVHQ4EFgQUmjuT2Qck8FE5l/Rqx/vJ07kk7owwCgYIKoZIzj0EAwIDSAAwRQ" +
      "IgMSfhr8YuOe/yO6DId7GvjWD5slc4yTrCap58yaoSuZoCIQCpYGejheCam5AeTiIesaMF" +
      "ILSgOXRZ+R2fB536if5SaA==",
  },
  {
    description:
      "Credimi WRPAC Trust Registry Infrastructure Trusted List Signer",
    x509:
      "MIICfTCCAiSgAwIBAgIUM2795qKczc8jTWWry8i/xOxF1qEwCgYIKoZIzj0EAwIwgY0xCz" +
      "AJBgNVBAYTAkVVMTQwMgYDVQQKDCtDcmVkaW1pIFdSUEFDIFRydXN0IFJlZ2lzdHJ5IElu" +
      "ZnJhc3RydWN0dXJlMUgwRgYDVQQDDD9DcmVkaW1pIFdSUEFDIFRydXN0IFJlZ2lzdHJ5IE" +
      "luZnJhc3RydWN0dXJlIFRydXN0ZWQgTGlzdCBTaWduZXIwHhcNMjYwODA0MTMyMjI1WhcN" +
      "MjcwODA0MTMyMjI1WjCBjTELMAkGA1UEBhMCRVUxNDAyBgNVBAoMK0NyZWRpbWkgV1JQQU" +
      "MgVHJ1c3QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUxSDBGBgNVBAMMP0NyZWRpbWkgV1JQ" +
      "QUMgVHJ1c3QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUgVHJ1c3RlZCBMaXN0IFNpZ25lcj" +
      "BZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABJmg2iEDUo34qLTSG91aANAAjHhIQDEwGBYZ" +
      "QQ9YIQYYcJP/Rf8YElM/jD3GqW+VBsTcV3DbTuuO1CiSsACCdLujYDBeMB8GA1UdIwQYMB" +
      "aAFC/O0sXY2JLkof983FdkiiiMF6f2MAwGA1UdEwEB/wQCMAAwDgYDVR0PAQH/BAQDAgeA" +
      "MB0GA1UdDgQWBBQvztLF2NiS5KH/fNxXZIoojBen9jAKBggqhkjOPQQDAgNHADBEAiBML2" +
      "LU6bKkqSoU8TtWfO0eysUIEhHxpv64kdncxzp+igIgGD0OAN9bZ53lBk4F9AMZzpa4JFHi" +
      "KafxpEbmjsSJUH0=",
  },
  {
    description:
      "Credimi WRPRC Trust Registry Infrastructure Trusted List Signer",
    x509:
      "MIICfjCCAiSgAwIBAgIUd+nAY0mKz1FSJYIhDwOibv7wtX4wCgYIKoZIzj0EAwIwgY0xCz" +
      "AJBgNVBAYTAkVVMTQwMgYDVQQKDCtDcmVkaW1pIFdSUFJDIFRydXN0IFJlZ2lzdHJ5IElu" +
      "ZnJhc3RydWN0dXJlMUgwRgYDVQQDDD9DcmVkaW1pIFdSUFJDIFRydXN0IFJlZ2lzdHJ5IE" +
      "luZnJhc3RydWN0dXJlIFRydXN0ZWQgTGlzdCBTaWduZXIwHhcNMjYwODA0MTMyNTUwWhcN" +
      "MjcwODA0MTMyNTUwWjCBjTELMAkGA1UEBhMCRVUxNDAyBgNVBAoMK0NyZWRpbWkgV1JQUk" +
      "MgVHJ1c3QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUxSDBGBgNVBAMMP0NyZWRpbWkgV1JQ" +
      "UkMgVHJ1c3QgUmVnaXN0cnkgSW5mcmFzdHJ1Y3R1cmUgVHJ1c3RlZCBMaXN0IFNpZ25lcj" +
      "BZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABPLvp1BCDp781mlJK8GOfJzpZ7nr6HX1o8po" +
      "4YyRU5I2IInYPauU4PIXeYvs7Qu9kZzsTfkclf5jBVzTd9vzqmqjYDBeMB8GA1UdIwQYMB" +
      "aAFDGy/aKP386tbc4+WWmGoRoS7kikMAwGA1UdEwEB/wQCMAAwDgYDVR0PAQH/BAQDAgeA" +
      "MB0GA1UdDgQWBBQxsv2ij9/OrW3OPllphqEaEu5IpDAKBggqhkjOPQQDAgNIADBFAiBJWb" +
      "dJx0j6iW/Nk5wyugRKKM34BnyXVyHnQkOHggBO2gIhAMIdlx7XhJVni74xveckOjuTiIOp" +
      "U8l02LSS4rxtTeEp",
  },
];

let pending: Promise<Trust.LoTEs> | undefined;
let cached: Trust.LoTEs = {};

const loadLoTEs = async () => {
  const { failures, lotes } = await Trust.bootstrapLoTEs({
    appFetch,
    loteUrls: Object.fromEntries(
      Object.entries(EUDI_LOTE_URLS).filter(
        ([profile]) => !cached[profile as Trust.LoTEProfile],
      ),
    ),
    trustedCertificates: EUDI_TRUSTED_CERTIFICATES.map(({ x509 }) => x509),
  });
  failures.forEach(({ error, profile }) =>
    console.warn(`Unable to load the ${profile} LoTE`, error),
  );
  cached = { ...cached, ...lotes };
  return cached;
};

/**
 * Returns the LoTEs needed by the IT-Wallet versions that adopt the EUDIW trust model,
 * or `undefined` for the previous versions.
 * The LoTEs are fetched and validated once, then cached in memory: a failed load is retried at the next call.
 */
export const getLoTEs = async (
  itwVersion: ItwVersion,
  environment: EnvType,
): Promise<Trust.LoTEs | undefined> => {
  if (itwVersion === "1.0.0") {
    return undefined;
  }
  if (environment !== "pre") {
    throw new Error(
      "Production EUDI trust lists are not configured. Credimi lists are for PRE only.",
    );
  }
  if (pending) return pending;
  cached = Object.fromEntries(
    Object.entries(cached).filter(
      ([, list]) =>
        Date.parse(list.document.ListAndSchemeInformation.NextUpdate) >
        Date.now(),
    ),
  );
  if (Object.keys(cached).length === Object.keys(EUDI_LOTE_URLS).length)
    return cached;
  pending = loadLoTEs().finally(() => {
    pending = undefined;
  });
  return pending;
};
