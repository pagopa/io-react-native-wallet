import {
  decode,
  EncryptJwe,
  isJwtError,
  isSignatureValid,
  JWT,
  thumbprint,
} from "@pagopa/expo-jwt";
import React, { useState } from "react";
import { Button, ScrollView, StyleSheet, Text, TextInput } from "react-native";

import { createLocalSignerFor, regenerateCryptoKey } from "../../utils/crypto";

const KEYTAG = "EXPO_JWT_PLAYGROUND_KEYTAG";

const DEFAULT_PAYLOAD = JSON.stringify({ iss: "expo-jwt", sub: "playground" });

/**
 * Playground to exercise the `@pagopa/expo-jwt` native operations independently of the wallet flows.
 * The signing key is generated in the device keystore, then its public key is used to verify, compute the
 * thumbprint and encrypt.
 */
export function JwtScreen() {
  const [payload, setPayload] = useState(DEFAULT_PAYLOAD);
  const [token, setToken] = useState("");
  const [publicJwk, setPublicJwk] = useState("");
  const [output, setOutput] = useState("Ready");
  const [busy, setBusy] = useState(false);

  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const result = await operation();
      setOutput(
        typeof result === "string" ? result : JSON.stringify(result, null, 2),
      );
    } catch (error: unknown) {
      setOutput(
        isJwtError(error)
          ? `${error.code}: ${error.message}`
          : error instanceof Error
            ? `${error.name}: ${error.message}`
            : JSON.stringify(error, null, 2),
      );
    } finally {
      setBusy(false);
    }
  };

  const signJwt = async () => {
    await regenerateCryptoKey(KEYTAG);
    const signer = createLocalSignerFor(KEYTAG);
    const jwk = await signer.getPublicKey();
    const jwt = await new JWT(signer)
      .setProtectedHeader({ kid: jwk.kid, typ: "JWT" })
      .setPayload(JSON.parse(payload))
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign();
    setPublicJwk(JSON.stringify(jwk));
    setToken(jwt);
    return jwt;
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <TextInput
        autoCapitalize="none"
        multiline
        onChangeText={setPayload}
        placeholder="JWT payload (JSON)"
        style={styles.input}
        value={payload}
      />
      <Button
        disabled={busy}
        onPress={() => void run(signJwt)}
        title="Sign JWT with a new keystore key"
      />
      <TextInput
        autoCapitalize="none"
        multiline
        onChangeText={setToken}
        placeholder="JWT"
        style={styles.input}
        value={token}
      />
      <Button
        disabled={busy || !token}
        onPress={() => void run(async () => decode(token))}
        title="Decode JWT"
      />
      <TextInput
        autoCapitalize="none"
        multiline
        onChangeText={setPublicJwk}
        placeholder="Public JWK (JSON)"
        style={styles.input}
        value={publicJwk}
      />
      <Button
        disabled={busy || !token || !publicJwk}
        onPress={() =>
          void run(() => isSignatureValid(token, JSON.parse(publicJwk)))
        }
        title="Verify signature"
      />
      <Button
        disabled={busy || !publicJwk}
        onPress={() => void run(() => thumbprint(JSON.parse(publicJwk)))}
        title="Compute JWK thumbprint"
      />
      <Button
        disabled={busy || !publicJwk}
        onPress={() =>
          void run(() =>
            new EncryptJwe(payload, {
              alg: "ECDH-ES",
              enc: "A256GCM",
            }).encrypt(JSON.parse(publicJwk)),
          )
        }
        title="Encrypt payload (ECDH-ES / A256GCM)"
      />
      <Text selectable style={styles.output}>
        {output}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    padding: 16,
  },
  input: {
    borderColor: "#d0d5dd",
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 44,
    padding: 10,
  },
  output: {
    fontFamily: "Courier",
  },
});
