import {
  createHeadlessEditor,
  createSetRangeFillCommand,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { createAirStationDocument } from "./airStation";
import type { DemoLocale } from "./demoControls";
import {
  createCanvasContextStub,
  createDemoStage,
  findKonvaChildren,
  readKonvaName,
  readKonvaText,
  readKonvaWidth,
  toNodeBindingValues,
} from "./demoStageTestUtils";

export { createCanvasContextStub, toNodeBindingValues };

export function createAirStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createAirStationDocument(),
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  return createDemoStage(materials, doc, locale);
}

export interface AirStageSnapshot {
  compressor: string | undefined;
  dryer: string | undefined;
  tankFeedback: string | undefined;
  tankBarWidth: number | undefined;
  hasLiquidWave: boolean;
  tankReading: string | undefined;
}

export function readAirStageState(handle: StageHandle): AirStageSnapshot {
  const stage: unknown = handle.stage;
  const mechanical = findKonvaChildren(stage, ".mechanical-feedback").map(readKonvaText);
  const rangeFeedbackNode = findKonvaChildren(stage, ".range-feedback")[0];
  const rangeBarNode = findKonvaChildren(stage, ".range-bar")[0];
  const liquidWaveNode = findKonvaChildren(stage, ".liquid-wave")[0];
  const tankGroup = findKonvaChildren(stage, "#tank")[0];
  const tankReadingNode = findKonvaChildren(tankGroup, "Text").find(
    (shape) => readKonvaName(shape) !== "range-feedback",
  );
  return {
    compressor: mechanical[0],
    dryer: mechanical[1],
    tankFeedback: readKonvaText(rangeFeedbackNode),
    tankBarWidth: readKonvaWidth(rangeBarNode),
    hasLiquidWave: Boolean(liquidWaveNode),
    tankReading: readKonvaText(tankReadingNode),
  };
}

/** Canonical edited document (tank max: 1 -> 2) used to assert cross-shell JSON parity. */
export function createCanonicalEditedAirStationJson(): string {
  const initialDocument = createAirStationDocument();
  const editor = createHeadlessEditor({ initialDocument });
  const tankRule = initialDocument.nodes.find((n) => n.id === "tank")!.motion!.rangeFill!;
  editor.execute(createSetRangeFillCommand("tank", { ...tankRule, max: 2 }));
  return JSON.stringify(editor.exportDocument());
}
