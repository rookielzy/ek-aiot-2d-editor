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

function createCanvasCommand(type: string, input: CanvasCommandInput): DocumentCommand {
  return issueDocumentCommand({ type }, projectCanvasCommandIntent(input), (draft, intent) => {
    const nextCanvas = resolveNextCanvasConfig(draft.canvas, intent);
    if (nextCanvas) draft.canvas = nextCanvas;
    return {};
  });
}

export function createSetCanvasSizeModeCommand(mode: CanvasSizeModeValue): DocumentCommand {
  return createCanvasCommand("canvas.set-size-mode", { kind: "set-size-mode", mode });
}

export function createSetCanvasFixedSizeCommand(width: number, height: number): DocumentCommand {
  return createCanvasCommand("canvas.set-fixed-size", { kind: "set-fixed-size", width, height });
}

export function createSetCanvasBackgroundColorCommand(color: string): DocumentCommand {
  return createCanvasCommand("canvas.set-background", { kind: "set-background", color });
}

export function createSetGridEnabledCommand(enabled: boolean): DocumentCommand {
  return createCanvasCommand("canvas.set-grid-enabled", { kind: "set-grid-enabled", enabled });
}

export function createSetGridSizeCommand(size: number): DocumentCommand {
  return createCanvasCommand("canvas.set-grid-size", { kind: "set-grid-size", size });
}

export function createSetGridColorCommand(color: string): DocumentCommand {
  return createCanvasCommand("canvas.set-grid-color", { kind: "set-grid-color", color });
}

export function createSetGridOpacityCommand(opacity: number): DocumentCommand {
  return createCanvasCommand("canvas.set-grid-opacity", { kind: "set-grid-opacity", opacity });
}

export function createSetGridStrokeWidthCommand(strokeWidth: number): DocumentCommand {
  return createCanvasCommand("canvas.set-grid-stroke-width", {
    kind: "set-grid-stroke-width",
    strokeWidth,
  });
}
