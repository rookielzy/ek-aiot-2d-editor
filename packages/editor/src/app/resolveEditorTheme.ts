import {
  EditorThemeMode,
  type EditorThemeMode as EditorThemeModeValue,
  type ResolvedEditorTheme,
} from "../types/ui";

export function resolveEditorTheme(
  themeMode: EditorThemeModeValue,
): ResolvedEditorTheme {
  if (themeMode === EditorThemeMode.LIGHT) return EditorThemeMode.LIGHT;
  if (themeMode === EditorThemeMode.DARK) return EditorThemeMode.DARK;

  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? EditorThemeMode.DARK
      : EditorThemeMode.LIGHT;
  }

  return EditorThemeMode.LIGHT;
}
