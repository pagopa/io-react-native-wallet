import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { type PersistConfig, persistReducer } from "redux-persist";

import type { RootState } from "../types";

// State type definition for the preferences slice
export interface PreferencesState {
  theme: ThemePreference;
}

export type ThemePreference = "dark" | "light" | "system";

// Initial state for the preferences slice
const initialState: PreferencesState = {
  theme: "system",
};

/**
 * Redux slice for the user preferences of the app, such as the color theme.
 */
export const preferencesSlice = createSlice({
  initialState,
  name: "preferences",
  reducers: {
    themePreferenceSet: (state, action: PayloadAction<ThemePreference>) => {
      state.theme = action.payload;
    },
  },
});

export const { themePreferenceSet } = preferencesSlice.actions;

const persistConfig: PersistConfig<PreferencesState> = {
  key: "preferences",
  storage: AsyncStorage,
};

export const preferencesReducer = persistReducer(
  persistConfig,
  preferencesSlice.reducer,
);

export const selectThemePreference = (state: RootState) =>
  state.preferences.theme;
