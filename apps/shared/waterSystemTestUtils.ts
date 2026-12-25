import {
  createHeadlessEditor,
  createSetRangeFillCommand,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import {
  createCanvasContextStub,
  createDemoStage,
  findKonvaChildren,
  readKonvaDash,
  readKonvaDashOffset,
  readKonvaName,
  readKonvaPoints,
  readKonvaRotation,
  readKonvaText,
  readKonvaVisible,
  roundToMicro,
  toNodeBindingValues,
} from "./demoStageTestUtils";
import { createWaterSystemDocument } from "./waterSystem";

export { createCanvasContextStub, toNodeBindingValues };

/** Number of wave surface samples emitted by `rangeFill.ts` before the closing base vertices. */
const LIQUID_WAVE_SAMPLE_COUNT = 48;

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];

export function createWaterStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createWaterSystemDocument(),
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  return createDemoStage(materials, doc, locale);
}

export interface WaterStageSnapshot {
  tankFeedback: string | undefined;
  tankWaveY: number | undefined;
  tankReading: string | undefined;
  valveAngle: number | undefined;
  valveVisible: boolean;
  valveFeedback: string | undefined;
  valveReading: string | undefined;
  pipeState: string | undefined;
  pipeArrowVisible: boolean;
  pipeArrowDirection: "forward" | "reverse" | "none";
  pipeDashOffset: number | undefined;
  meterReading: string | undefined;
}

function readWaveMeanY(waveNode: DemoShape | undefined): number | undefined {
  const points = readKonvaPoints(waveNode);
  if (!points || points.length < LIQUID_WAVE_SAMPLE_COUNT * 2) return undefined;
  let sum = 0;
  for (let i = 0; i < LIQUID_WAVE_SAMPLE_COUNT; i++) {
    sum += points[2 * i + 1]!;
  }
  return roundToMicro(sum / LIQUID_WAVE_SAMPLE_COUNT);
}

function readArrowDirection(
  arrowNode: DemoShape | undefined,
  visible: boolean,
): "forward" | "reverse" | "none" {
  if (!visible) return "none";
  const points = readKonvaPoints(arrowNode);
  if (!points || points.length < 4) return "none";
  if (points[2]! > points[0]!) return "forward";
  if (points[2]! < points[0]!) return "reverse";
  return "none";
}

function readRoundedDashOffset(overlayNode: DemoShape | undefined): number | undefined {
  const offset = readKonvaDashOffset(overlayNode);
  return offset === undefined ? undefined : roundToMicro(offset);
}

export function readWaterStageState(handle: StageHandle): WaterStageSnapshot {
  const { stage } = handle;
  const rangeFeedbackNode = findKonvaChildren(stage, ".range-feedback")[0];
  const liquidWaveNode = findKonvaChildren(stage, ".liquid-wave")[0];
  const tankGroup = findKonvaChildren(stage, "#tank")[0];
  const tankReadingNode = findKonvaChildren(tankGroup, "Text").find(
    (shape) => readKonvaName(shape) !== "range-feedback",
  );

  const valveHandleNode = findKonvaChildren(stage, ".valve-handle")[0];
  const valveVisible = Boolean(readKonvaVisible(valveHandleNode));
  const valveFeedbackNode = findKonvaChildren(stage, ".rotation-feedback")[0];
  const valveGroup = findKonvaChildren(stage, "#valve")[0];
  const valveReadingNode = findKonvaChildren(valveGroup, "Text").find(
    (shape) => readKonvaName(shape) !== "rotation-feedback",
  );

  const pipeGroup = findKonvaChildren(stage, "#pipe")[0];
  const pipeStateNode = findKonvaChildren(stage, ".pipe-state")[0];
  const pipeArrowNode = findKonvaChildren(stage, ".pipe-runtime-arrow")[0];
  const pipeArrowVisible = Boolean(readKonvaVisible(pipeArrowNode));
  const pipeOverlayNode = findKonvaChildren(pipeGroup, "Line").find((shape) => {
    const dash = readKonvaDash(shape);
    return Array.isArray(dash) && dash.length > 0;
  });

  const meterGroup = findKonvaChildren(stage, "#meter")[0];
  const meterReadingNode = findKonvaChildren(meterGroup, "Text")[0];

  return {
    tankFeedback: readKonvaText(rangeFeedbackNode),
    tankWaveY: liquidWaveNode ? readWaveMeanY(liquidWaveNode) : undefined,
    tankReading: readKonvaText(tankReadingNode),
    valveAngle: valveVisible ? readKonvaRotation(valveHandleNode) : undefined,
    valveVisible,
    valveFeedback: readKonvaText(valveFeedbackNode),
    valveReading: readKonvaText(valveReadingNode),
    pipeState: readKonvaText(pipeStateNode),
    pipeArrowVisible,
    pipeArrowDirection: readArrowDirection(pipeArrowNode, pipeArrowVisible),
    pipeDashOffset: readRoundedDashOffset(pipeOverlayNode),
    meterReading: readKonvaText(meterReadingNode),
  };
}

/** Canonical edited document (tank max: 100 -> 200) used to assert cross-shell JSON parity. */
export function createCanonicalEditedWaterSystemJson(): string {
  const initialDocument = createWaterSystemDocument();
  const editor = createHeadlessEditor({ initialDocument });
  const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
  editor.execute(createSetRangeFillCommand("tank", { ...tankRule, max: 200 }));
  return JSON.stringify(editor.exportDocument());
}
