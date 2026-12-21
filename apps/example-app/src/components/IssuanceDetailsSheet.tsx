import {
  H4,
  IOButton,
  IOColors,
  ListItemInfo,
  VSpacer,
} from "@pagopa/io-app-design-system";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SupportedCredentials } from "../store/types";

import {
  type IssuanceInfo,
  selectIssuanceInfo,
} from "../store/reducers/issuance";
import { useAppSelector } from "../store/utils";
import { MAX_DEFERRED_ATTEMPTS } from "../utils/deferred";

const statusLabels: Record<IssuanceInfo["status"], string> = {
  failed: "Failed",
  issued: "Issued",
  pending: "Waiting for the Issuer",
};

const getNotificationLabel = ({ notification, status }: IssuanceInfo) => {
  if (notification) {
    return `${notification.event} (${notification.outcome})`;
  }
  return status === "pending" ? "Not sent yet" : "Not sent";
};

/**
 * Bottom sheet that shows the progress of a deferred issuance. It opens automatically
 * when the Issuer defers the issuance of a credential and stays open until it is closed.
 */
export const IssuanceDetailsSheet = () => {
  const issuance = useAppSelector(selectIssuanceInfo);
  const [credentialType, setCredentialType] = useState<SupportedCredentials>();
  const shownTransactions = useRef(new Set<string>());
  const { bottom } = useSafeAreaInsets();

  useEffect(() => {
    const entries = Object.entries(issuance) as [
      SupportedCredentials,
      IssuanceInfo | undefined,
    ][];
    for (const [type, info] of entries) {
      const transactionId = info?.deferred?.transactionId;
      if (transactionId && !shownTransactions.current.has(transactionId)) {
        shownTransactions.current.add(transactionId);
        setCredentialType(type);
      }
    }
  }, [issuance]);

  const info = credentialType ? issuance[credentialType] : undefined;
  const close = () => setCredentialType(undefined);

  return (
    <Modal
      animationType="slide"
      onRequestClose={close}
      transparent
      visible={!!info?.deferred}
    >
      <Pressable
        accessibilityLabel="Close"
        accessibilityRole="button"
        onPress={close}
        style={styles.backdrop}
      />
      {info?.deferred && (
        <View style={[styles.sheet, { paddingBottom: bottom + 16 }]}>
          <View style={styles.header}>
            <H4>Deferred issuance</H4>
            {info.status === "pending" && <ActivityIndicator />}
          </View>
          <ScrollView>
            <ListItemInfo label="Credential" value={credentialType} />
            <ListItemInfo label="Status" value={statusLabels[info.status]} />
            {info.error && <ListItemInfo label="Error" value={info.error} />}
            <ListItemInfo
              label="Transaction ID"
              value={info.deferred.transactionId}
            />
            <ListItemInfo
              label="Interval"
              value={`${info.deferred.interval}s`}
            />
            <ListItemInfo
              label="Requests to the Deferred Endpoint"
              value={`${info.deferred.requests}/${MAX_DEFERRED_ATTEMPTS}`}
            />
            <ListItemInfo
              label="Access Token"
              value={info.tokenRefreshed ? "Refreshed" : "Not refreshed"}
            />
            <ListItemInfo
              label="Notification"
              value={getNotificationLabel(info)}
            />
          </ScrollView>
          <VSpacer />
          <IOButton fullWidth label="Close" onPress={close} />
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: "#00000080",
    flex: 1,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  sheet: {
    backgroundColor: IOColors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "80%",
    paddingHorizontal: 24,
    paddingTop: 24,
  },
});
