import {
  createStage,
  DEFAULT_STAGE_UI_MESSAGES,
  ROTATION_FEEDBACK_LABELS,
  type BindingValues,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";

const noop = () => undefined;

export function createCanvasContextStub(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  const context: Partial<CanvasRenderingContext2D> = {
    canvas,
    createLinearGradient: () => ({ addColorStop: noop }) as unknown as CanvasGradient,
    getImageData: () => ({ data: pixels, width: 10, height: 10, colorSpace: "srgb" }),
    measureText: () => ({ width: 40 }) as TextMetrics,
  };
  return new Proxy(context, {
    get: (target, property) => Reflect.get(target, property) ?? noop,
  }) as CanvasRenderingContext2D;
}

export function createDemoStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument,
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  const byType = new Map(materials.map((item) => [item.type, item]));
  const container = document.createElement("div");
  document.body.append(container);
  const handle = createStage(container, {
    resolveMaterialByType: (type) => byType.get(type) ?? null,
    uiMessages: {
      ...DEFAULT_STAGE_UI_MESSAGES,
      rotationFeedback:
        locale === "en-US" ? ROTATION_FEEDBACK_LABELS.en : ROTATION_FEEDBACK_LABELS.zh,
    },
  });
  handle.setCanvasConfig(doc.canvas);
  handle.setNodes(doc.nodes);
  return { handle, container };
}

export function toNodeBindingValues(
  values: BindingValues,
): Record<string, Record<string, BindingValues[string]>> {
  const grouped: Record<string, Record<string, BindingValues[string]>> = {};
  for (const [key, value] of Object.entries(values)) {
    const [deviceId, propertyId] = key.split(":");
    if (!deviceId || !propertyId) continue;
    grouped[deviceId] ??= {};
    grouped[deviceId]![propertyId] = value;
  }
  return grouped;
}

export function findKonvaChildren(node: unknown, selector: string): unknown[] {
  if (
    node &&
    typeof node === "object" &&
    "find" in node &&
    typeof (node as { find: unknown }).find === "function"
  ) {
    const result = (node as { find: (query: string) => unknown }).find(selector);
    return Array.isArray(result) ? result : [];
  }
  return [];
}

function callMethod<T>(
  node: unknown,
  method: string,
  guard: (v: unknown) => v is T,
): T | undefined {
  if (
    node &&
    typeof node === "object" &&
    method in node &&
    typeof (node as Record<string, unknown>)[method] === "function"
  ) {
    const value = (node as Record<string, () => unknown>)[method]!();
    return guard(value) ? value : undefined;
  }
  return undefined;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isNumberArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === "number");

export function readKonvaText(node: unknown): string | undefined {
  return callMethod(node, "text", isString);
}

export function readKonvaName(node: unknown): string | undefined {
  return callMethod(node, "name", isString);
}

export function readKonvaWidth(node: unknown): number | undefined {
  return callMethod(node, "width", isNumber);
}

export function readKonvaPoints(node: unknown): number[] | undefined {
  return callMethod(node, "points", isNumberArray);
}

export function readKonvaRotation(node: unknown): number | undefined {
  return callMethod(node, "rotation", isNumber);
}

export function readKonvaVisible(node: unknown): boolean | undefined {
  return callMethod(node, "visible", isBoolean);
}

export function readKonvaDashOffset(node: unknown): number | undefined {
  return callMethod(node, "dashOffset", isNumber);
}

export function readKonvaDash(node: unknown): number[] | undefined {
  return callMethod(node, "dash", isNumberArray);
}
