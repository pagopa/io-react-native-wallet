import type { ComponentProps } from "react";

import {
  IOVisualCostants,
  ModuleSummary,
  VSpacer,
} from "@pagopa/io-app-design-system";
import { useNavigation } from "@react-navigation/native";
import { useMemo } from "react";
import { FlatList } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ModuleSummaryProps = ComponentProps<typeof ModuleSummary>;

export const LibrariesScreen = () => {
  const navigation = useNavigation();

  const libraries: ModuleSummaryProps[] = useMemo(
    () => [
      {
        description: "Test ISO 18013, CBOR and COSE",
        icon: "chevronRight",
        label: "Expo ISO 18013",
        onPress: () => navigation.navigate("Iso18013"),
      },
      {
        description: "Test device integrity and attestation",
        icon: "chevronRight",
        label: "Expo Integrity",
        onPress: () => navigation.navigate("Integrity"),
      },
      {
        description: "Test JWT signing, verification and encryption",
        icon: "chevronRight",
        label: "Expo JWT",
        onPress: () => navigation.navigate("Jwt"),
      },
    ],
    [navigation],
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
