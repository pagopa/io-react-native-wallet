/*
WARNING: This component is not referenced anywhere, but is used
for development purposes. for development purposes. Don't REMOVE it!
*/
import {
  BodySmall,
  HStack,
  IconButton,
  IoText,
  useIOColors,
} from "@pagopa/io-app-design-system";
import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { TruncatableValue } from "../../utils/strings";

import { clipboardSetStringWithFeedback } from "../../utils/clipboard";
import { truncateObjectStrings } from "../../utils/strings";

type ExpandableProps =
  | {
      expandable: true;
      isExpanded?: boolean;
    }
  | {
      expandable?: false;
      isExpanded?: undefined;
    };

type Props = ExpandableProps & {
  data: unknown;
  title: string;
};

/**
 * This component allows to print the content of an object in an elegant and readable way.
 * and to copy its content to the clipboard by pressing on the title.
 * The component it is rendered only if debug mode is enabled
 */
export const DebugPrettyPrint = ({
  data,
  expandable = true,
  isExpanded = false,
  title,
}: Props) => {
  const colors = useIOColors();
  const [expanded, setExpanded] = useState(isExpanded);

  const content = useMemo(() => {
    if ((expandable && !expanded) || !expandable) {
      return null;
    }

    return (
      <View
        pointerEvents="box-only"
        style={[styles.content, { backgroundColor: colors.surface.secondary }]}
      >
        <IoText
          color={colors.text.content.secondary}
          font="FiraCode"
          lineHeight={18}
          size={12}
          weight="Medium"
        >
          {JSON.stringify(
            truncateObjectStrings(data as TruncatableValue),
            null,
            2,
          )}
        </IoText>
      </View>
    );
  }, [colors, data, expandable, expanded]);

  return (
    <View style={styles.container} testID="DebugPrettyPrintTestID">
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface.action.danger.default },
        ]}
      >
        <BodySmall color={colors.foreground.onAction.danger} weight="Semibold">
          {title}
        </BodySmall>
        <HStack space={16}>
          <IconButton
            accessibilityLabel="copy"
            color="contrast"
            icon={"copy"}
            iconSize={20}
            onPress={() =>
              clipboardSetStringWithFeedback(JSON.stringify(data, null, 2))
            }
          />
          {expandable && (
            <IconButton
              accessibilityLabel="show"
              color="contrast"
              icon={expanded ? "eyeHide" : "eyeShow"}
              iconSize={24}
              onPress={() => setExpanded((_) => !_)}
            />
          )}
        </HStack>
      </View>
      {content}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 4,
    marginVertical: 4,
    overflow: "hidden",
  },
  content: {
    padding: 8,
  },
  header: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 12,
  },
});
