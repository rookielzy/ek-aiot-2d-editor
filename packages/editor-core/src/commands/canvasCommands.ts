import { CanvasSizeMode } from "../types/schema";
import type { CanvasConfig, CanvasSizeMode as CanvasSizeModeValue } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import { projectClampedInteger, projectClampedNumber } from "./contentCommandSupport";
import type { DocumentCommand } from "./types";

export type CanvasCommandInput =
  | { readonly kind: "set-size-mode"; readonly mode: CanvasSizeModeValue }
  | { readonly kind: "set-fixed-size"; readonly width: number; readonly height: number }
  | { readonly kind: "set-background"; readonly color: string }
  | { readonly kind: "set-grid-enabled"; readonly enabled: boolean }
  | { readonly kind: "set-grid-size"; readonly size: number }
  | { readonly kind: "set-grid-color"; readonly color: string }
  | { readonly kind: "set-grid-opacity"; readonly opacity: number }
  | { readonly kind: "set-grid-stroke-width"; readonly strokeWidth: number };

export type CanvasCommandIntent =
  | { readonly kind: "set-size-mode"; readonly mode: CanvasSizeModeValue | null }
  | {
      readonly kind: "set-fixed-size";
      readonly width: number | null;
      readonly height: number | null;
    }
  | { readonly kind: "set-background"; readonly color: string }
  | { readonly kind: "set-grid-enabled"; readonly enabled: boolean }
  | { readonly kind: "set-grid-size"; readonly size: number | null }
  | { readonly kind: "set-grid-color"; readonly color: string }
  | { readonly kind: "set-grid-opacity"; readonly opacity: number | null }
  | { readonly kind: "set-grid-stroke-width"; readonly strokeWidth: number | null };

export interface UpdateCanvasSettingsInput {
  readonly backgroundColor?: string;
  readonly fixedSize?: { readonly width: number; readonly height: number };
  readonly grid?: {
    readonly enabled?: boolean;
    readonly size?: number;
    readonly color?: string;
    readonly opacity?: number;
    readonly strokeWidth?: number;
  };
  readonly snapping?: { readonly enabled: boolean };
}

type UpdateCanvasSettingsIntent = {
  readonly backgroundColor: string | null;
  readonly fixedSize: { readonly width: number; readonly height: number } | null;
  readonly grid: {
    readonly enabled: boolean | null;
    readonly size: number | null;
    readonly color: string | null;
    readonly opacity: number | null;
    readonly strokeWidth: number | null;
  };
  readonly snappingEnabled: boolean | null;
};

export function projectCanvasCommandIntent(input: CanvasCommandInput): CanvasCommandIntent {
  switch (input.kind) {
    case "set-size-mode":
      return {
        kind: input.kind,
        mode:
          input.mode === CanvasSizeMode.FIT || input.mode === CanvasSizeMode.FIXED
            ? input.mode
            : null,
      };
    case "set-fixed-size":
      return {
        kind: input.kind,
        width: projectClampedInteger(input.width, 1, 16384),
        height: projectClampedInteger(input.height, 1, 16384),
      };
    case "set-grid-size":
      return { kind: input.kind, size: projectClampedInteger(input.size, 4, 512) };
    case "set-grid-opacity":
      return { kind: input.kind, opacity: projectClampedNumber(input.opacity, 0, 1) };
    case "set-grid-stroke-width":
      return {
        kind: input.kind,
        strokeWidth: projectClampedInteger(input.strokeWidth, 1, 8),
      };
    case "set-background":
    case "set-grid-enabled":
    case "set-grid-color":
      return input;
  }
}

export function resolveNextCanvasConfig(
  current: CanvasConfig,
  intent: CanvasCommandIntent,
): CanvasConfig | undefined {
  switch (intent.kind) {
    case "set-size-mode":
      if (intent.mode === null || intent.mode === current.sizeMode) return undefined;
      return { ...current, sizeMode: intent.mode };
    case "set-fixed-size":
      if (intent.width === null || intent.height === null) return undefined;
      if (intent.width === current.fixedSize.width && intent.height === current.fixedSize.height) {
        return undefined;
      }
      return { ...current, fixedSize: { width: intent.width, height: intent.height } };
    case "set-background":
      if (intent.color === current.backgroundColor) return undefined;
      return { ...current, backgroundColor: intent.color };
    case "set-grid-enabled":
      if (intent.enabled === current.grid.enabled) return undefined;
      return { ...current, grid: { ...current.grid, enabled: intent.enabled } };
    case "set-grid-size":
      if (intent.size === null || intent.size === current.grid.size) return undefined;
      return { ...current, grid: { ...current.grid, size: intent.size } };
    case "set-grid-color":
      if (intent.color === current.grid.color) return undefined;
      return { ...current, grid: { ...current.grid, color: intent.color } };
    case "set-grid-opacity":
      if (intent.opacity === null || intent.opacity === current.grid.opacity) return undefined;
      return { ...current, grid: { ...current.grid, opacity: intent.opacity } };
    case "set-grid-stroke-width":
      if (intent.strokeWidth === null || intent.strokeWidth === current.grid.strokeWidth) {
        return undefined;
      }
      return { ...current, grid: { ...current.grid, strokeWidth: intent.strokeWidth } };
  }
}

function createCanvasCommand(input: CanvasCommandInput): DocumentCommand {
  return issueDocumentCommand(
    { type: `canvas.${input.kind}` },
    projectCanvasCommandIntent(input),
    (draft, intent) => {
      const nextCanvas = resolveNextCanvasConfig(draft.canvas, intent);
      if (nextCanvas) draft.canvas = nextCanvas;
      return {};
    },
  );
}

export function createSetCanvasSizeModeCommand(mode: CanvasSizeModeValue): DocumentCommand {
  return createCanvasCommand({ kind: "set-size-mode", mode });
}

export function createSetCanvasFixedSizeCommand(width: number, height: number): DocumentCommand {
  return createCanvasCommand({ kind: "set-fixed-size", width, height });
}

export function createSetCanvasBackgroundColorCommand(color: string): DocumentCommand {
  return createCanvasCommand({ kind: "set-background", color });
}

export function createSetGridEnabledCommand(enabled: boolean): DocumentCommand {
  return createCanvasCommand({ kind: "set-grid-enabled", enabled });
}

export function createSetGridSizeCommand(size: number): DocumentCommand {
  return createCanvasCommand({ kind: "set-grid-size", size });
}

export function createSetGridColorCommand(color: string): DocumentCommand {
  return createCanvasCommand({ kind: "set-grid-color", color });
}

export function createSetGridOpacityCommand(opacity: number): DocumentCommand {
  return createCanvasCommand({ kind: "set-grid-opacity", opacity });
}

export function createSetGridStrokeWidthCommand(strokeWidth: number): DocumentCommand {
  return createCanvasCommand({
    kind: "set-grid-stroke-width",
    strokeWidth,
  });
}

export function createUpdateCanvasSettingsCommand(
  input: UpdateCanvasSettingsInput,
): DocumentCommand {
  const width = input.fixedSize ? projectClampedInteger(input.fixedSize.width, 1, 16384) : null;
  const height = input.fixedSize ? projectClampedInteger(input.fixedSize.height, 1, 16384) : null;
  const intent: UpdateCanvasSettingsIntent = {
    backgroundColor: typeof input.backgroundColor === "string" ? input.backgroundColor : null,
    fixedSize: width !== null && height !== null ? { width, height } : null,
    grid: {
      enabled: typeof input.grid?.enabled === "boolean" ? input.grid.enabled : null,
      size:
        typeof input.grid?.size === "number"
          ? projectClampedInteger(input.grid.size, 4, 512)
          : null,
      color: typeof input.grid?.color === "string" ? input.grid.color : null,
      opacity:
        typeof input.grid?.opacity === "number"
          ? projectClampedNumber(input.grid.opacity, 0, 1)
          : null,
      strokeWidth:
        typeof input.grid?.strokeWidth === "number"
          ? projectClampedInteger(input.grid.strokeWidth, 1, 8)
          : null,
    },
    snappingEnabled: typeof input.snapping?.enabled === "boolean" ? input.snapping.enabled : null,
  };

  return issueDocumentCommand({ type: "canvas.update-settings" }, intent, (draft, settings) => {
    const current = draft.canvas;
    const fixedSize = settings.fixedSize ?? current.fixedSize;
    const backgroundColor = settings.backgroundColor ?? current.backgroundColor;
    const grid = {
      enabled: settings.grid.enabled ?? current.grid.enabled,
      size: settings.grid.size ?? current.grid.size,
      color: settings.grid.color ?? current.grid.color,
      opacity: settings.grid.opacity ?? current.grid.opacity,
      strokeWidth: settings.grid.strokeWidth ?? current.grid.strokeWidth,
    };
    const currentSnappingEnabled = current.snapping?.enabled ?? false;
    const nextSnappingEnabled = settings.snappingEnabled ?? currentSnappingEnabled;
    const changed =
      (settings.fixedSize !== null &&
        (current.sizeMode !== CanvasSizeMode.FIXED ||
          current.fixedSize.width !== fixedSize.width ||
          current.fixedSize.height !== fixedSize.height)) ||
      current.backgroundColor !== backgroundColor ||
      current.grid.enabled !== grid.enabled ||
      current.grid.size !== grid.size ||
      current.grid.color !== grid.color ||
      current.grid.opacity !== grid.opacity ||
      current.grid.strokeWidth !== grid.strokeWidth ||
      (settings.snappingEnabled !== null &&
        (current.snapping === undefined || currentSnappingEnabled !== nextSnappingEnabled));
    if (!changed) return {};

    draft.canvas = {
      sizeMode: settings.fixedSize ? CanvasSizeMode.FIXED : current.sizeMode,
      fixedSize: { ...fixedSize },
      backgroundColor,
      grid,
      ...(settings.snappingEnabled !== null || current.snapping
        ? { snapping: { enabled: nextSnappingEnabled } }
        : {}),
      ...(current.underlay ? { underlay: current.underlay } : {}),
    };
    return {};
  });
}
