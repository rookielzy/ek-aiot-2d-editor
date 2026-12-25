import {
  createStage,
  DEFAULT_STAGE_UI_MESSAGES,
  ROTATION_FEEDBACK_LABELS,
  type BindingValues,
  type DataRequestDescriptor,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";

type DemoStage = StageHandle["stage"];
type DemoShape = ReturnType<DemoStage["find"]>[number];
interface DemoNodeLike {
  find?: (selector: string) => DemoShape[];
  text?: () => string;
  name?: () => string;
  fill?: () => string;
  stroke?: () => string;
  strokeWidth?: () => number;
  width?: () => number;
  points?: () => number[];
  rotation?: () => number;
  visible?: () => boolean;
  dashOffset?: () => number;
  dash?: () => number[];
}

const noop = () => undefined;

export function roundToMicro(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function createGetRequestDescriptor(url: string): DataRequestDescriptor {
  return {
    method: "GET",
    readOnly: true,
    url,
    headers: {},
    body: null,
    auth: { kind: "none" },
    credentialRef: null,
    timeoutMs: 10_000,
    maxResponseBytes: 1_000_000,
    signal: new AbortController().signal,
  };
}

export function createCanvasContextStub(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  const gradientStub: CanvasGradient = { addColorStop: noop };
  const textMetricsStub = { width: 40 } as TextMetrics;
  const context: Partial<CanvasRenderingContext2D> = {
    canvas,
    createLinearGradient: () => gradientStub,
    getImageData: () => ({ data: pixels, width: 10, height: 10, colorSpace: "srgb" }),
    measureText: () => textMetricsStub,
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
  handle.setTopologicalConnections(doc.topologicalConnections);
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

export function findKonvaChildren(
  node: DemoStage | DemoShape | undefined,
  selector: string,
): DemoShape[] {
  const queryable: DemoNodeLike | undefined = node;
  if (typeof queryable?.find !== "function") return [];
  return queryable.find(selector);
}

export function readKonvaText(node: DemoShape | undefined): string | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.text === "function" ? candidate.text() : undefined;
}

export function readKonvaName(node: DemoShape | undefined): string | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.name === "function" ? candidate.name() : undefined;
}

export function readKonvaFill(node: DemoShape | undefined): string | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.fill === "function" ? candidate.fill() : undefined;
}

export function readKonvaStroke(node: DemoShape | undefined): string | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.stroke === "function" ? candidate.stroke() : undefined;
}

export function readKonvaWidth(node: DemoShape | undefined): number | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.width === "function" ? candidate.width() : undefined;
}

export function readKonvaPoints(node: DemoShape | undefined): number[] | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.points === "function" ? candidate.points() : undefined;
}

export function readKonvaRotation(node: DemoShape | undefined): number | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.rotation === "function" ? candidate.rotation() : undefined;
}

export function readKonvaVisible(node: DemoShape | undefined): boolean | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.visible === "function" ? candidate.visible() : undefined;
}

export function readKonvaDashOffset(node: DemoShape | undefined): number | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.dashOffset === "function" ? candidate.dashOffset() : undefined;
}

export function readKonvaDash(node: DemoShape | undefined): number[] | undefined {
  const candidate: DemoNodeLike | undefined = node;
  return typeof candidate?.dash === "function" ? candidate.dash() : undefined;
}
