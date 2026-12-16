import {
  IODSExperimentalContextProvider,
  IOThemeContextProvider,
  ToastProvider,
} from "@pagopa/io-app-design-system";
import { NavigationContainer } from "@react-navigation/native";
import "react-native-url-polyfill/auto";
import { StatusBar } from "expo-status-bar";
import React, { type PropsWithChildren, useEffect } from "react";
import { StyleSheet, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";

import { DebugDataOverlay } from "./components/debug/DebugDataOverlay";
import {
  MainStackNavigator,
  useNavigationTheme,
} from "./navigator/MainStackNavigator";
import { selectThemePreference } from "./store/reducers/preferences";
import { persistor, store } from "./store/store";
import { useAppSelector } from "./store/utils";
import { applyThemePreference } from "./utils/theme";

/**
 * Applies the theme preference set in the settings. The DS provider, with no
 * explicit theme, resolves the app color scheme on every render: subscribing to
 * `useColorScheme` re-renders it whenever the scheme changes, either because of
 * the preference or because the device switches between light and dark mode.
 */
const AppThemeProvider = ({ children }: PropsWithChildren) => {
  const themePreference = useAppSelector(selectThemePreference);
  useColorScheme();

  useEffect(() => {
    applyThemePreference(themePreference);
  }, [themePreference]);

  return <IOThemeContextProvider>{children}</IOThemeContextProvider>;
};

const ThemedNavigationContainer = ({ children }: PropsWithChildren) => (
  <NavigationContainer theme={useNavigationTheme()}>
    {children}
  </NavigationContainer>
);

// Applies the persisted preference before the first render, to avoid a flash of the system theme
const onBeforeLift = () =>
  applyThemePreference(selectThemePreference(store.getState()));

export default function App() {
  return (
    <GestureHandlerRootView style={styles.container}>
      <Provider store={store}>
        <PersistGate
          loading={null}
          onBeforeLift={onBeforeLift}
          persistor={persistor}
        >
          <AppThemeProvider>
            <IODSExperimentalContextProvider isExperimentaEnabled={true}>
              <SafeAreaProvider>
                <ToastProvider>
                  <StatusBar style="auto" />
                  <DebugDataOverlay />
                  <ThemedNavigationContainer>
                    <MainStackNavigator />
                  </ThemedNavigationContainer>
                </ToastProvider>
              </SafeAreaProvider>
            </IODSExperimentalContextProvider>
          </AppThemeProvider>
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
