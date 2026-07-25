"use client";

import { useEffect } from "react";
import { useThemeStore } from "@/stores/theme-store";

/** Applies persisted theme (default dark). Preference lives only in Ajustes. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const hydrate = useThemeStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return children;
}
