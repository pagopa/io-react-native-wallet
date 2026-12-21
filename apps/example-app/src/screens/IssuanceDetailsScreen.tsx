import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import {
  ContentWrapper,
  Divider,
  H4,
  IOButton,
  ListItemInfo,
  VSpacer,
} from "@pagopa/io-app-design-system";
import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { MainStackNavParamList } from "../navigator/MainStackNavigator";

import {
  type IssuanceInfo,
  selectIssuanceInfo,
} from "../store/reducers/issuance";
import { useAppSelector } from "../store/utils";
import { MAX_DEFERRED_ATTEMPTS } from "../utils/deferred";

type ScreenProps = NativeStackScreenProps<
  MainStackNavParamList,
  "IssuanceDetails"
>;

const statusLabels: Record<IssuanceInfo["status"], string> = {
  failed: "Failed",
  issued: "Issued",
  pending: "Waiting for the Issuer",
};

const getNotificationLabel = ({ notification }: IssuanceInfo) =>
  notification ? `${notification.event} (${notification.outcome})` : "Not sent";

/**
 * Screen, presented as a sheet, that shows the progress of a deferred issuance.
 */
export const IssuanceDetailsScreen = ({ navigation, route }: ScreenProps) => {
  const { credentialType } = route.params;
  const info = useAppSelector(selectIssuanceInfo)[credentialType];
  const { bottom } = useSafeAreaInsets();

  return (
    <ContentWrapper style={{ paddingBottom: bottom + 16, paddingTop: 24 }}>
      <View style={styles.header}>
        <H4>Deferred issuance</H4>
        {info?.status === "pending" && <ActivityIndicator />}
      </View>
      <VSpacer size={8} />
      <ListItemInfo label="Credential" value={credentialType} />
      {info?.deferred && (
        <>
          <Divider />
          <ListItemInfo label="Status" value={statusLabels[info.status]} />
          {info.error && (
            <>
              <Divider />
              <ListItemInfo label="Error" value={info.error} />
            </>
          )}
          <Divider />
          <ListItemInfo
            label="Transaction ID"
            value={info.deferred.transactionId}
          />
          <Divider />
          <ListItemInfo
            label="Interval"
            value={`${info.deferred.interval} seconds`}
          />
          <Divider />
          <ListItemInfo
            label="Requests to the Deferred Endpoint"
            value={`${info.deferred.requests} of ${MAX_DEFERRED_ATTEMPTS}`}
          />
          <Divider />
          <ListItemInfo
            label="Access Token"
            value={info.tokenRefreshed ? "Refreshed" : "Not refreshed"}
          />
          <Divider />
          <ListItemInfo
            label="Notification"
            value={getNotificationLabel(info)}
          />
        </>
      )}
      <VSpacer size={24} />
      <IOButton fullWidth label="Close" onPress={navigation.goBack} />
    </ContentWrapper>
  );
};

const styles = StyleSheet.create({
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});
