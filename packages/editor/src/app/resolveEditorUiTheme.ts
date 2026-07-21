import type { StageUiTheme } from "@ek-aiot/2d-editor-core";
import type { ResolvedEditorTheme } from "../types/ui";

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
  shellBg: "#f8fafc",
  panelBg: "#ffffff",
  panelBorder: "#e2e8f0",
  panelSurface: "#ffffff",
  textPrimary: "#0f172a",
  textMuted: "#64748b",
  accent: "#2563eb",
  accentHover: "#1d4ed8",
  accentSoft: "rgba(37, 99, 235, 0.12)",
  accentText: "#ffffff",
  success: "#059669",
  danger: "#dc2626",
  warning: "#d97706",
  canvas: {
    accent: "#2563eb",
    accentSoftFill: "rgba(37, 99, 235, 0.12)",
    borderMuted: "#94a3b8",
    overlaySurface: "#ffffff",
    overlayText: "#0f172a",
    placeholderFill: "#f1f5f9",
    warning: "#d97706",
    worldBoundsStroke: "#94a3b8",
  },
};

const DARK_THEME_TOKENS: EditorUiThemeTokens = {
  shellBg: "#020617",
  panelBg: "#0f172a",
  panelBorder: "#334155",
  panelSurface: "#111827",
  textPrimary: "#e2e8f0",
  textMuted: "#94a3b8",
  accent: "#60a5fa",
  accentHover: "#3b82f6",
  accentSoft: "rgba(96, 165, 250, 0.18)",
  accentText: "#0f172a",
  success: "#34d399",
  danger: "#f87171",
  warning: "#fbbf24",
  canvas: {
    accent: "#60a5fa",
    accentSoftFill: "rgba(96, 165, 250, 0.18)",
    borderMuted: "#64748b",
    overlaySurface: "#0f172a",
    overlayText: "#e2e8f0",
    placeholderFill: "#1e293b",
    warning: "#fbbf24",
    worldBoundsStroke: "#64748b",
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
): EditorUiThemeTokens {
  return cloneThemeTokens(resolvedTheme === "dark" ? DARK_THEME_TOKENS : LIGHT_THEME_TOKENS);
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
