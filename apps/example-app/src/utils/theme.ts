import { Appearance } from "react-native";

import type { ThemePreference } from "../store/reducers/preferences";

/**
 * Overrides the app color scheme at native level, so that the design system,
 * the navigation, the status bar and the native UI (alerts, keyboard) follow it.
 * The "system" preference restores the device color scheme.
 */
export const applyThemePreference = (preference: ThemePreference) =>
  Appearance.setColorScheme(
    preference === "system" ? "unspecified" : preference,
  );
