import {
  createHeadlessEditor,
  createScenarioPlayer,
  createSetRangeFillCommand,
  EditorMode,
  type EditorDocument,
  type MaterialItem,
  type MeterRule,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import type { DemoLocale } from "./demoControls";
import {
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
} from "./demoStageTestUtils";
import { createPowerMonitorDocument } from "./powerMonitor";

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];

export function createPowerStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createPowerMonitorDocument(),
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  return createDemoStage(materials, doc, locale);
}

export function getMeterRangeRule(doc: EditorDocument): MeterRule {
  const rule = doc.nodes.find((n) => n.id === "meter")?.motion?.rangeFill;
  if (!rule || rule.kind !== "meter") {
    throw new Error("Expected meter rangeFill rule on node #meter");
  }
  return rule;
}

export function findBusOverlayNode(busGroup: DemoShape | undefined): DemoShape | undefined {
  return findKonvaChildren(busGroup, "Line").find((shape) => {
    const dash = readKonvaDash(shape);
    return Array.isArray(dash) && dash.length > 0;
  });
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
  const busOverlayNode = findBusOverlayNode(busGroup);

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
  const meterRule = getMeterRangeRule(initialDocument);
  editor.execute(createSetRangeFillCommand("meter", { ...meterRule, min: -200, max: 200 }));
  return JSON.stringify(editor.exportDocument());
}

export interface EditedPowerReplaySamples {
  at0: PowerStageSnapshot;
  at1000: PowerStageSnapshot;
  at1100: PowerStageSnapshot;
  at1200: PowerStageSnapshot;
  staticAt1200: PowerStageSnapshot;
  at3000: PowerStageSnapshot;
  at3200: PowerStageSnapshot;
  at4000: PowerStageSnapshot;
  at5000: PowerStageSnapshot;
}

/** Replays an edited (-200..200 kW) power monitor document on a fresh Stage and collects key frames. */
export function collectEditedPowerReplaySamples(
  materials: readonly MaterialItem[],
  doc: EditorDocument,
): EditedPowerReplaySamples {
  const { handle, container } = createPowerStage(materials, doc, "zh-CN");
  handle.setMode(EditorMode.PREVIEW);
  const player = createScenarioPlayer(
    () => handle,
    () => {},
  );
  try {
    player.load(doc, doc.canvas.motion!.scenarios![0]!);

    player.seek(0);
    const at0 = readPowerStageState(handle);

    player.seek(1000);
    const at1000 = readPowerStageState(handle);

    player.seek(1100);
    const at1100 = readPowerStageState(handle);

    player.seek(1200);
    const at1200 = readPowerStageState(handle);

    handle.setMotionViewer({ mode: "static" });
    const staticAt1200 = readPowerStageState(handle);
    handle.setMotionViewer({ mode: "full" });

    player.seek(3000);
    const at3000 = readPowerStageState(handle);

    player.seek(3200);
    const at3200 = readPowerStageState(handle);

    player.seek(4000);
    const at4000 = readPowerStageState(handle);

    player.seek(5000);
    const at5000 = readPowerStageState(handle);

    return {
      at0,
      at1000,
      at1100,
      at1200,
      staticAt1200,
      at3000,
      at3200,
      at4000,
      at5000,
    };
  } finally {
    player.close();
    handle.destroy();
    container.remove();
  }
}
