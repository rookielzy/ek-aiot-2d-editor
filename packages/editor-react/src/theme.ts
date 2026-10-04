import type { StageUiTheme } from "@ek-aiot/2d-editor-core";
import { useEffect, useState } from "react";
export type EditorThemeMode = "light" | "dark" | "system";
type ResolvedEditorTheme = "light" | "dark";

export interface EditorUiThemeTokens {
  shellBg: string;
  panelBg: string;
  panelBorder: string;
  panelSurface: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
  success: string;
  danger: string;
  warning: string;
  canvas: StageUiTheme;
}

export type EditorCssVars = Record<string, string>;

const LIGHT_THEME_TOKENS: EditorUiThemeTokens = {
  shellBg: "#f8f9fb",
  panelBg: "#ffffff",
  panelBorder: "#e9e9ee",
  panelSurface: "#ffffff",
  textPrimary: "#17191d",
  textMuted: "#707580",
  accent: "#3155ff",
  accentHover: "#1d4ed8",
  accentSoft: "rgba(37, 99, 235, 0.12)",
  accentText: "#ffffff",
  success: "#059669",
  danger: "#dc2626",
  warning: "#d97706",
  canvas: {
    accent: "#3155ff",
    accentSoftFill: "rgba(37, 99, 235, 0.12)",
    borderMuted: "#a1aaba",
    overlaySurface: "#ffffff",
    overlayText: "#17191d",
    placeholderFill: "#f1f5f9",
    warning: "#d97706",
    worldBoundsStroke: "#a1aaba",
  },
};

const DARK_THEME_TOKENS: EditorUiThemeTokens = {
  shellBg: "#151a23",
  panelBg: "#1a1e28",
  panelBorder: "#303748",
  panelSurface: "#242936",
  textPrimary: "#edf0f6",
  textMuted: "#a1aaba",
  accent: "#60a5fa",
  accentHover: "#3b82f6",
  accentSoft: "rgba(96, 165, 250, 0.18)",
  accentText: "#17191d",
  success: "#34d399",
  danger: "#f87171",
  warning: "#fbbf24",
  canvas: {
    accent: "#60a5fa",
    accentSoftFill: "rgba(96, 165, 250, 0.18)",
    borderMuted: "#707580",
    overlaySurface: "#17191d",
    overlayText: "#e9e9ee",
    placeholderFill: "#1e293b",
    warning: "#fbbf24",
    worldBoundsStroke: "#707580",
  },
};

function cloneCanvasTheme(theme: StageUiTheme): StageUiTheme {
  return {
    accent: theme.accent,
    accentSoftFill: theme.accentSoftFill,
    borderMuted: theme.borderMuted,
    overlaySurface: theme.overlaySurface,
    overlayText: theme.overlayText,
    placeholderFill: theme.placeholderFill,
    warning: theme.warning,
    worldBoundsStroke: theme.worldBoundsStroke,
  };
}

function cloneThemeTokens(theme: EditorUiThemeTokens): EditorUiThemeTokens {
  return {
    shellBg: theme.shellBg,
    panelBg: theme.panelBg,
    panelBorder: theme.panelBorder,
    panelSurface: theme.panelSurface,
    textPrimary: theme.textPrimary,
    textMuted: theme.textMuted,
    accent: theme.accent,
    accentHover: theme.accentHover,
    accentSoft: theme.accentSoft,
    accentText: theme.accentText,
    success: theme.success,
    danger: theme.danger,
    warning: theme.warning,
    canvas: cloneCanvasTheme(theme.canvas),
  };
}

export function resolveEditorUiThemeTokens(
  resolvedTheme: ResolvedEditorTheme,
  accentColor?: string,
): EditorUiThemeTokens {
  const tokens = cloneThemeTokens(
    resolvedTheme === "dark" ? DARK_THEME_TOKENS : LIGHT_THEME_TOKENS,
  );
  if (accentColor) {
    tokens.accent = accentColor;
    tokens.accentHover = accentColor;
    tokens.accentSoft = `color-mix(in srgb, ${accentColor} 12%, transparent)`;
  }
  return tokens;
}

export function toEditorCssVars(tokens: EditorUiThemeTokens): EditorCssVars {
  return {
    "--ek-shell-bg": tokens.shellBg,
    "--ek-panel-bg": tokens.panelBg,
    "--ek-panel-border": tokens.panelBorder,
    "--ek-panel-surface": tokens.panelSurface,
    "--ek-text-primary": tokens.textPrimary,
    "--ek-text-muted": tokens.textMuted,
    "--ek-accent": tokens.accent,
    "--ek-accent-hover": tokens.accentHover,
    "--ek-accent-soft": tokens.accentSoft,
    "--ek-accent-text": tokens.accentText,
    "--ek-success": tokens.success,
    "--ek-danger": tokens.danger,
    "--ek-warning": tokens.warning,
  };
}

export function useResolvedShellTheme(mode: EditorThemeMode) {
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches),
  );
  useEffect(() => {
    if (mode !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [mode]);
  return mode === "system" ? (systemDark ? "dark" : "light") : mode;
}
