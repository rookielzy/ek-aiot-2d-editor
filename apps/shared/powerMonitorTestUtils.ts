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
  readKonvaFill,
  readKonvaName,
  readKonvaPoints,
  readKonvaRotation,
  readKonvaText,
  readKonvaVisible,
  roundToMicro,
  toNodeBindingValues,
} from "./demoStageTestUtils";
import { createPowerMonitorDocument } from "./powerMonitor";

export { createCanvasContextStub, toNodeBindingValues };

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];

export function createPowerStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createPowerMonitorDocument(),
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  return createDemoStage(materials, doc, locale);
}

export interface PowerStageSnapshot {
  cabinetState: string | undefined;
  cabinetLampFills: string[];
  cabinetAlarm: string | undefined;
  meterNeedleAngle: number | undefined;
  meterFeedback: string | undefined;
  meterReading: string | undefined;
  busState: string | undefined;
  busArrowVisible: boolean;
  busArrowDirection: "forward" | "reverse" | "none";
  busDashOffset: number | undefined;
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

function readRoundedNumber(value: number | undefined): number | undefined {
  return value === undefined ? undefined : roundToMicro(value);
}

export function readPowerStageState(handle: StageHandle): PowerStageSnapshot {
  const { stage } = handle;
  const cabinetGroup = findKonvaChildren(stage, "#cabinet")[0];
  const cabinetStateNode = findKonvaChildren(cabinetGroup, ".style-feedback")[0];
  const cabinetLampNodes = findKonvaChildren(cabinetGroup, ".signal-lamp");
  const cabinetLampFills = cabinetLampNodes
    .map((lamp) => readKonvaFill(lamp))
    .filter((fill): fill is string => typeof fill === "string");
  const alarmNode = findKonvaChildren(stage, ".host-alarm")[0];

  const meterGroup = findKonvaChildren(stage, "#meter")[0];
  const meterNeedleNode = findKonvaChildren(meterGroup, ".meter-needle")[0];
  const meterFeedbackNode = findKonvaChildren(meterGroup, ".range-feedback")[0];
  const meterReadingNode = findKonvaChildren(meterGroup, "Text").find(
    (shape) => readKonvaName(shape) !== "range-feedback",
  );

  const busGroup = findKonvaChildren(stage, "#bus")[0];
  const busStateNode = findKonvaChildren(busGroup, ".pipe-state")[0];
  const busArrowNode = findKonvaChildren(busGroup, ".pipe-runtime-arrow")[0];
  const busArrowVisible = Boolean(readKonvaVisible(busArrowNode));
  const busOverlayNode = findKonvaChildren(busGroup, "Line").find((shape) => {
    const dash = readKonvaDash(shape);
    return Array.isArray(dash) && dash.length > 0;
  });

  return {
    cabinetState: readKonvaText(cabinetStateNode),
    cabinetLampFills,
    cabinetAlarm: readKonvaText(alarmNode),
    meterNeedleAngle: meterNeedleNode
      ? readRoundedNumber(readKonvaRotation(meterNeedleNode))
      : undefined,
    meterFeedback: readKonvaText(meterFeedbackNode),
    meterReading: readKonvaText(meterReadingNode),
    busState: readKonvaText(busStateNode),
    busArrowVisible,
    busArrowDirection: readArrowDirection(busArrowNode, busArrowVisible),
    busDashOffset: readRoundedNumber(readKonvaDashOffset(busOverlayNode)),
  };
}

/** Canonical edited document (meter range: -100..100 -> -200..200) for cross-shell JSON parity. */
export function createCanonicalEditedPowerMonitorJson(): string {
  const initialDocument = createPowerMonitorDocument();
  const editor = createHeadlessEditor({ initialDocument });
  const meterRule = initialDocument.nodes.find((n) => n.id === "meter")!.motion!.rangeFill!;
  if (meterRule.kind !== "meter") {
    throw new Error("Expected meter rangeFill rule");
  }
  editor.execute(createSetRangeFillCommand("meter", { ...meterRule, min: -200, max: 200 }));
  return JSON.stringify(editor.exportDocument());
}
