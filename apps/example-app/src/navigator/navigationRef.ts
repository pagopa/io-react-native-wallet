import { createNavigationContainerRef } from "@react-navigation/native";

import type { MainStackNavParamList } from "./MainStackNavigator";

/**
 * Navigation ref used to navigate from outside the screens.
 */
export const navigationRef =
  createNavigationContainerRef<MainStackNavParamList>();
