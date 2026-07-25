export type UiTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "video-studio.theme";
export const DEFAULT_THEME: UiTheme = "dark";

export function isUiTheme(value: unknown): value is UiTheme {
  return value === "dark" || value === "light";
}

export function readStoredTheme(): UiTheme {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isUiTheme(raw) ? raw : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyThemeToDocument(theme: UiTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}
