import {
  generateHardwareKey,
  generateHardwareSignatureWithAssertion,
  getAttestation,
  isAttestationServiceAvailable,
  isIntegrityError,
  isPlayServicesAvailable,
  prepareIntegrityToken,
  requestIntegrityToken,
} from "@io-app-wallet/expo-integrity";
import { Body, useIOColors } from "@pagopa/io-app-design-system";
import { useState } from "react";
import {
  Button,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputProps,
} from "react-native";
import { v4 as uuid } from "uuid";

import { selectEnv } from "../../store/reducers/environment";
import { useAppSelector } from "../../store/utils";
import { getEnv } from "../../utils/environment";

const ThemedTextInput = (props: TextInputProps) => {
  const colors = useIOColors();
  return (
    <TextInput
      autoCapitalize="none"
      placeholderTextColor={colors.text.helper.default}
      style={[
        styles.input,
        {
          borderColor: colors.stroke.input,
          color: colors.text.content.default,
        },
      ]}
      {...props}
    />
  );
};

export function IntegrityScreen() {
  const env = useAppSelector(selectEnv);
  const { GOOGLE_CLOUD_PROJECT_NUMBER } = getEnv(env);
  const [challenge, setChallenge] = useState("");
  const [keyTag, setKeyTag] = useState("");
  const [clientData, setClientData] = useState("");
  const [output, setOutput] = useState("Ready");
  const [busy, setBusy] = useState(false);

  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const result = await operation();
      setOutput(
        result === undefined ? "Success" : JSON.stringify(result, null, 2),
      );
    } catch (error: unknown) {
      setOutput(
        isIntegrityError(error)
          ? `${error.code}: ${error.message}`
          : error instanceof Error
            ? `${error.name}: ${error.message}`
            : JSON.stringify(error, null, 2),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Body>
        Use a fresh server challenge. Results require server-side verification.
      </Body>
      <Button
        disabled={busy}
        onPress={() =>
          void run(() =>
            Platform.OS === "ios"
              ? isAttestationServiceAvailable()
              : isPlayServicesAvailable(),
          )
        }
        title="Check service availability"
      />
      {Platform.OS === "android" && (
        <>
          <Button
            disabled={busy}
            onPress={() =>
              void run(() => prepareIntegrityToken(GOOGLE_CLOUD_PROJECT_NUMBER))
            }
            title="Prepare token provider"
          />
          <ThemedTextInput
            onChangeText={setClientData}
            placeholder="Request hash (optional)"
            value={clientData}
          />
          <Button
            disabled={busy}
            onPress={() =>
              void run(() => requestIntegrityToken(clientData || undefined))
            }
            title="Request integrity token"
          />
        </>
      )}
      {Platform.OS === "ios" && (
        <Button
          disabled={busy}
          onPress={() =>
            void run(async () => {
              const key = await generateHardwareKey();
              setKeyTag(key);
              return key;
            })
          }
          title="Generate hardware key"
        />
      )}
      <ThemedTextInput
        onChangeText={setChallenge}
        placeholder="Challenge"
        value={challenge}
      />
      <ThemedTextInput
        onChangeText={setKeyTag}
        placeholder="Hardware key tag"
        value={keyTag}
      />
      {Platform.OS === "android" && (
        <Button
          disabled={busy}
          onPress={() => setKeyTag(uuid())}
          title="Generate new key tag"
        />
      )}
      <Button
        disabled={busy || !challenge || !keyTag}
        onPress={() => void run(() => getAttestation(challenge, keyTag))}
        title="Get attestation"
      />
      {Platform.OS === "ios" && (
        <>
          <ThemedTextInput
            onChangeText={setClientData}
            placeholder="Client data"
            value={clientData}
          />
          <Button
            disabled={busy || !keyTag || !clientData}
            onPress={() =>
              void run(() =>
                generateHardwareSignatureWithAssertion(clientData, keyTag),
              )
            }
            title="Generate assertion"
          />
        </>
      )}
      <Body selectable>{busy ? "Working..." : output}</Body>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, padding: 20 },
  input: { borderWidth: 1, padding: 8 },
});
