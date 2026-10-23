"use client";

import { create } from "zustand";
import {
  applyThemeToDocument,
  DEFAULT_THEME,
  readStoredTheme,
  THEME_STORAGE_KEY,
  type UiTheme,
} from "@/lib/theme";

type ThemeState = {
  theme: UiTheme;
  hydrated: boolean;
  hydrate: () => void;
  setTheme: (theme: UiTheme) => void;
};

export const useThemeStore = create<ThemeState>((set) => ({
  theme: DEFAULT_THEME,
  hydrated: false,
  hydrate: () => {
    const theme = readStoredTheme();
    applyThemeToDocument(theme);
    set({ theme, hydrated: true });
  },
  setTheme: (theme) => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
    set({ theme });
  },
}));
