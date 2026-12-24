import {
  createHeadlessEditor,
  createSetRangeFillCommand,
  createStage,
  DEFAULT_STAGE_UI_MESSAGES,
  ROTATION_FEEDBACK_LABELS,
  type BindingValues,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { createAirStationDocument } from "./airStation";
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

export function createAirStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createAirStationDocument(),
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

export interface AirStageSnapshot {
  compressor: string | undefined;
  dryer: string | undefined;
  tankFeedback: string | undefined;
  tankBarWidth: number | undefined;
  hasLiquidWave: boolean;
  tankReading: string | undefined;
}

function readText(node: unknown): string | undefined {
  if (
    node &&
    typeof node === "object" &&
    "text" in node &&
    typeof (node as { text: unknown }).text === "function"
  ) {
    const value = (node as { text: () => unknown }).text();
    return typeof value === "string" ? value : undefined;
  }
  return undefined;
}

function readName(node: unknown): string | undefined {
  if (
    node &&
    typeof node === "object" &&
    "name" in node &&
    typeof (node as { name: unknown }).name === "function"
  ) {
    const value = (node as { name: () => unknown }).name();
    return typeof value === "string" ? value : undefined;
  }
  return undefined;
}

function readWidth(node: unknown): number | undefined {
  if (
    node &&
    typeof node === "object" &&
    "width" in node &&
    typeof (node as { width: unknown }).width === "function"
  ) {
    const value = (node as { width: () => unknown }).width();
    return typeof value === "number" ? value : undefined;
  }
  return undefined;
}

function findChildren(node: unknown, selector: string): unknown[] {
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

export function readAirStageState(handle: StageHandle): AirStageSnapshot {
  const stage: unknown = handle.stage;
  const mechanical = findChildren(stage, ".mechanical-feedback").map(readText);
  const rangeFeedbackNode = findChildren(stage, ".range-feedback")[0];
  const rangeBarNode = findChildren(stage, ".range-bar")[0];
  const liquidWaveNode = findChildren(stage, ".liquid-wave")[0];
  const tankGroup = findChildren(stage, "#tank")[0];
  const tankReadingNode = findChildren(tankGroup, "Text").find(
    (shape) => readName(shape) !== "range-feedback",
  );
  return {
    compressor: mechanical[0],
    dryer: mechanical[1],
    tankFeedback: readText(rangeFeedbackNode),
    tankBarWidth: readWidth(rangeBarNode),
    hasLiquidWave: Boolean(liquidWaveNode),
    tankReading: readText(tankReadingNode),
  };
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

/** Canonical edited document (tank max: 1 -> 2) used to assert cross-shell JSON parity. */
export function createCanonicalEditedAirStationJson(): string {
  const initialDocument = createAirStationDocument();
  const editor = createHeadlessEditor({ initialDocument });
  const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
  editor.execute(createSetRangeFillCommand("tank", { ...tankRule, max: 2 }));
  return JSON.stringify(editor.exportDocument());
}
