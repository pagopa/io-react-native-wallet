import {
  IODSExperimentalContextProvider,
  IOThemeContextProvider,
  ToastProvider,
} from "@pagopa/io-app-design-system";
import "react-native-url-polyfill/auto";
import { StatusBar } from "expo-status-bar";
import React, { type PropsWithChildren } from "react";
import { StyleSheet, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";

import { DebugDataOverlay } from "./components/debug/DebugDataOverlay";
import { MainStackNavigator } from "./navigator/MainStackNavigator";
import { persistor, store } from "./store/store";

/**
 * Follows the device color scheme. The DS provider, with no explicit theme,
 * resolves the system scheme on every render: subscribing to `useColorScheme`
 * re-renders it whenever the user switches between light and dark mode.
 */
const SystemThemeProvider = ({ children }: PropsWithChildren) => {
  useColorScheme();
  return <IOThemeContextProvider>{children}</IOThemeContextProvider>;
};

export default function App() {
  return (
    <GestureHandlerRootView style={styles.container}>
      <Provider store={store}>
        <PersistGate loading={null} persistor={persistor}>
          <SystemThemeProvider>
            <IODSExperimentalContextProvider isExperimentaEnabled={true}>
              <SafeAreaProvider>
                <ToastProvider>
                  <StatusBar style="auto" />
                  <DebugDataOverlay />
                  <MainStackNavigator />
                </ToastProvider>
              </SafeAreaProvider>
            </IODSExperimentalContextProvider>
          </SystemThemeProvider>
        </PersistGate>
      </Provider>
    </GestureHandlerRootView>
  );
}

export const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
