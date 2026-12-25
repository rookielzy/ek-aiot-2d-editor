import {
  createHeadlessEditor,
  createSetEmphasisCommand,
  createSetMotionEventsCommand,
  createSetRotationRuleCommand,
  type EditorDocument,
  type Emphasis,
  type MaterialItem,
  type MotionEventRule,
  type RotationRule,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { createBasicMotionWallDocument, type BasicMotionItemId } from "./basicMotionWall";
import type { DemoLocale } from "./demoControls";
import {
  createDemoStage,
  findKonvaChildren,
  readKonvaDash,
  readKonvaDashOffset,
  readKonvaFill,
  readKonvaRotation,
  readKonvaText,
  readKonvaVisible,
  roundToMicro,
} from "./demoStageTestUtils";

export interface ManualFramesController {
  readonly pending: Map<number, FrameRequestCallback>;
  frame: (ms: number) => void;
}

export function createManualFrames(
  stubGlobal: (name: string, value: unknown) => void,
): ManualFramesController {
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  stubGlobal("cancelAnimationFrame", (id: number) => {
    pending.delete(id);
  });
  return {
    pending,
    frame(ms: number) {
      const batch = [...pending.values()];
      pending.clear();
      for (const callback of batch) callback(ms);
    },
  };
}

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];
interface MotionNodeLike {
  x?: () => number;
  y?: () => number;
  scaleX?: () => number;
  scaleY?: () => number;
  opacity?: () => number;
  shadowBlur?: () => number;
  shadowOpacity?: () => number;
  stroke?: () => string;
  getParent?: () => DemoShape | null;
}

export function createBasicWallStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument = createBasicMotionWallDocument(),
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  return createDemoStage(materials, doc, locale);
}

function readNum(value: number | undefined): number | undefined {
  return value === undefined ? undefined : roundToMicro(value);
}

function readShapeAttrs(shape: DemoShape | undefined) {
  const like = shape as MotionNodeLike | undefined;
  return {
    x: readNum(like?.x?.()),
    y: readNum(like?.y?.()),
    scaleX: readNum(like?.scaleX?.()),
    scaleY: readNum(like?.scaleY?.()),
    opacity: readNum(like?.opacity?.()),
    shadowBlur: readNum(like?.shadowBlur?.()),
    shadowOpacity: readNum(like?.shadowOpacity?.()),
    stroke: like?.stroke?.(),
  };
}

export function findPrimaryRect(handle: StageHandle, id: BasicMotionItemId): DemoShape | undefined {
  const group = findKonvaChildren(handle.stage, `#${id}`)[0];
  return findKonvaChildren(group, "Rect")[0];
}

export function findMotionWrapper(
  handle: StageHandle,
  id: BasicMotionItemId,
): DemoShape | undefined {
  const rect = findPrimaryRect(handle, id) as MotionNodeLike | undefined;
  const parent = rect?.getParent?.() ?? undefined;
  const group = findKonvaChildren(handle.stage, `#${id}`)[0];
  return parent && parent !== group ? parent : undefined;
}

export interface BasicWallStageSnapshot {
  b01Rotation: number | undefined;
  b02ScaleX: number | undefined;
  b03OffsetX: number | undefined;
  b04Opacity: number | undefined;
  b05Fill: string | undefined;
  b05Feedback: string | undefined;
  b06FrameStroke: string | undefined;
  b06ShadowBlur: number | undefined;
  b06ShadowOpacity: number | undefined;
  b07MarkerVisible: boolean | undefined;
  b08SwingAngle: number | undefined;
  b08Feedback: string | undefined;
  b09ShakeX: number | undefined;
  b09ShakeY: number | undefined;
  b10TraceDash: number[] | undefined;
  b10TraceDashOffset: number | undefined;
  b11SweepCount: number;
  b11MaskCount: number;
  b12TransitionCount: number;
  b12TransitionOpacity: number | undefined;
  b12TransitionX: number | undefined;
  b12TransitionScaleX: number | undefined;
}

/**
 * Reads observable Konva stage state across all 12 showcase tiles (B01-B12).
 * Note: emphasis markers (.emphasis) for B07 and B09 are matched by their distinct authored colors.
 */
export function readBasicWallStageState(handle: StageHandle): BasicWallStageSnapshot {
  const { stage } = handle;
  const b01Rect = findPrimaryRect(handle, "b01");
  const b02Layer = findMotionWrapper(handle, "b02");
  const b03Layer = findMotionWrapper(handle, "b03");
  const b04Layer = findMotionWrapper(handle, "b04");

  const b05Group = findKonvaChildren(stage, "#b05")[0];
  const b05Rect = findPrimaryRect(handle, "b05");
  const b05Feedback = readKonvaText(findKonvaChildren(b05Group, ".style-feedback")[0]);

  const b06Frame = findKonvaChildren(stage, ".emphasis-frame")[0];
  const b06Attrs = readShapeAttrs(b06Frame);

  const emphasisMarkers = findKonvaChildren(stage, ".emphasis");
  const b07Marker = emphasisMarkers.find(
    (node) => readKonvaFill(node)?.toLowerCase() === "#ef4444",
  );
  const b09Marker = emphasisMarkers.find(
    (node) => readKonvaFill(node)?.toLowerCase() === "#f97316",
  );
  const b09Attrs = readShapeAttrs(b09Marker);

  const b08Group = findKonvaChildren(stage, "#b08")[0];
  const b08Arm = findKonvaChildren(b08Group, ".swing-arm")[0];
  const b08Feedback = readKonvaText(findKonvaChildren(b08Group, ".mechanical-feedback")[0]);

  const b10Group = findKonvaChildren(stage, "#b10")[0];
  const b10Trace = findKonvaChildren(b10Group, ".path-trace")[0];

  const b11Group = findKonvaChildren(stage, "#b11")[0];
  const b11Sweeps = findKonvaChildren(b11Group, ".scene-sweep");
  const b11Masks = findKonvaChildren(b11Group, ".scene-mask");

  const b12Group = findKonvaChildren(stage, "#b12")[0];
  const b12Transitions = findKonvaChildren(b12Group, ".scene-transition");
  const b12Attrs = readShapeAttrs(b12Transitions[0]);

  return {
    b01Rotation: readNum(readKonvaRotation(b01Rect)),
    b02ScaleX: readShapeAttrs(b02Layer).scaleX,
    b03OffsetX: readShapeAttrs(b03Layer).x,
    b04Opacity: readShapeAttrs(b04Layer).opacity,
    b05Fill: readKonvaFill(b05Rect),
    b05Feedback,
    b06FrameStroke: b06Attrs.stroke,
    b06ShadowBlur: b06Attrs.shadowBlur,
    b06ShadowOpacity: b06Attrs.shadowOpacity,
    b07MarkerVisible: readKonvaVisible(b07Marker),
    b08SwingAngle: readNum(readKonvaRotation(b08Arm)),
    b08Feedback,
    b09ShakeX: b09Attrs.x,
    b09ShakeY: b09Attrs.y,
    b10TraceDash: readKonvaDash(b10Trace),
    b10TraceDashOffset: readNum(readKonvaDashOffset(b10Trace)),
    b11SweepCount: b11Sweeps.length,
    b11MaskCount: b11Masks.length,
    b12TransitionCount: b12Transitions.length,
    b12TransitionOpacity: b12Attrs.opacity,
    b12TransitionX: b12Attrs.x,
    b12TransitionScaleX: b12Attrs.scaleX,
  };
}

export interface BasicWallCanonicalEdits {
  readonly b01Rotation: RotationRule;
  readonly b09Emphasis: Emphasis;
  readonly b11Events: MotionEventRule[];
}

export function getBasicWallCanonicalEdits(doc: EditorDocument): BasicWallCanonicalEdits {
  const b01Rule = doc.nodes.find((n) => n.id === "b01")?.motion?.rotation;
  const b09Rule = doc.nodes.find((n) => n.id === "b09")?.motion?.emphasis;
  const b11Events = doc.nodes.find((n) => n.id === "b11")?.motion?.events;
  if (!b01Rule) throw new Error("Expected rotation rule on #b01");
  if (!b09Rule || b09Rule.kind !== "shake") throw new Error("Expected shake emphasis on #b09");
  if (!b11Events) throw new Error("Expected motion events on #b11");

  return {
    b01Rotation: { ...b01Rule, rpm: 30 },
    b09Emphasis: { ...b09Rule, amplitude: 5 },
    b11Events: b11Events.map((ev) =>
      ev.id === "b11-sweep" ? { ...ev, angle: 60, width: 32 } : { ...ev },
    ),
  };
}

/**
 * Canonical edited wall JSON for cross-shell parity:
 * - B01 rotation rpm 15 -> 30
 * - B09 shake amplitude 4 -> 5
 * - B11 sweep angle 45 -> 60, width 24 -> 32
 */
export function createCanonicalEditedBasicWallJson(): string {
  const initial = createBasicMotionWallDocument();
  const editor = createHeadlessEditor({ initialDocument: initial });
  const edits = getBasicWallCanonicalEdits(initial);

  editor.execute(createSetRotationRuleCommand("b01", edits.b01Rotation));
  editor.execute(createSetEmphasisCommand("b09", edits.b09Emphasis));
  editor.execute(createSetMotionEventsCommand("b11", edits.b11Events));
  return JSON.stringify(editor.exportDocument());
}
