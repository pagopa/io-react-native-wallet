import type { ComponentProps } from "react";

import {
  IOVisualCostants,
  ModuleSummary,
  VSpacer,
} from "@pagopa/io-app-design-system";
import { useNavigation } from "@react-navigation/native";
import React, { useMemo } from "react";
import { Alert, FlatList } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { selectWalletInstanceAttestationAsMdoc } from "../store/reducers/attestation";
import { selectCredential } from "../store/reducers/credential";
import { useAppSelector } from "../store/utils";

type ModuleSummaryProps = ComponentProps<typeof ModuleSummary>;

export const LibrariesScreen = () => {
  const navigation = useNavigation();
  const walletAttestationMdoc = useAppSelector(
    selectWalletInstanceAttestationAsMdoc,
  );
  const mDL = useAppSelector(selectCredential("mso_mdoc_mDL"));

  const libraries: ModuleSummaryProps[] = useMemo(
    () => [
      {
        description: "Test device integrity and attestation",
        icon: "chevronRight",
        label: "Expo Integrity",
        onPress: () => navigation.navigate("Integrity"),
      },
      {
        description: "Test ISO 18013 proximity presentation",
        icon: "chevronRight",
        label: "ISO 18013",
        onPress: () =>
          walletAttestationMdoc && mDL
            ? navigation.navigate("Proximity")
            : Alert.alert("Register a wallet instance and obtain an mDL first"),
      },
    ],
    [mDL, navigation, walletAttestationMdoc],
  );

  return (
    <SafeAreaView edges={["bottom"]}>
      <FlatList
        contentContainerStyle={{
          margin: IOVisualCostants.appMarginDefault,
        }}
        data={libraries}
        keyExtractor={(item, index) => `${item.label}-${index}`}
        ListFooterComponent={<VSpacer size={32} />}
        renderItem={({ item }) => (
          <>
            <ModuleSummary
              description={item.description}
              icon={item.icon}
              label={item.label}
              onPress={item.onPress}
            />
            <VSpacer />
          </>
        )}
      />
    </SafeAreaView>
  );
};
