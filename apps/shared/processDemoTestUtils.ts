import {
  applyStageBindingValues,
  createHeadlessEditor,
  createSetSequenceStepCommand,
  createSetTravelCommand,
  planSequence,
  projectDataSourceRuntimeValues,
  sequenceFrames,
  type BindingValues,
  type EditorDocument,
  type PathTravel,
  type SequenceStep,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  findKonvaChildren,
  readKonvaDashOffset,
  readKonvaRotation,
  readKonvaText,
  readKonvaVisible,
  roundToMicro,
} from "./demoStageTestUtils";
import { createProcessDemoDocument } from "./processDemo";

type DemoShape = ReturnType<StageHandle["stage"]["find"]>[number];
interface TransformableLike {
  getAbsoluteTransform?: (top?: DemoShape) => {
    point: (p: { x: number; y: number }) => { x: number; y: number };
  };
  getParent?: () => DemoShape | null;
  dashEnabled?: () => boolean;
}

/**
 * Projects flat live binding values identically to Vue/React shells so measured path travel,
 * pump impeller, valve handles, routes, tanks, and measurement texts all receive full payloads.
 */
export function applyProcessLiveValues(
  handle: StageHandle,
  doc: EditorDocument,
  values: BindingValues,
): void {
  const projected = projectDataSourceRuntimeValues({
    snapshot: {
      nodes: doc.nodes,
      dataSources: doc.dataSources,
    },
    hostBindingValues: values,
  });
  applyStageBindingValues(handle, projected);
}

function readTravelCenter(
  handle: StageHandle,
  nodeId: string,
  width: number,
  height: number,
): { x: number; y: number } | undefined {
  const group = findKonvaChildren(handle.stage, `#${nodeId}`)[0] as TransformableLike | undefined;
  const travelLayer = findKonvaChildren(group as DemoShape | undefined, ".path-travel")[0] as
    | TransformableLike
    | undefined;
  const parent = group?.getParent?.();
  if (!travelLayer?.getAbsoluteTransform || !parent) return undefined;
  const pt = travelLayer.getAbsoluteTransform(parent).point({ x: width / 2, y: height / 2 });
  return { x: roundToMicro(pt.x), y: roundToMicro(pt.y) };
}

export interface ProcessStageSnapshot {
  pumpImpellerRotation: number | undefined;
  pumpFeedback: string | undefined;
  valveAHandleAngle: number | undefined;
  valveBHandleAngle: number | undefined;
  routeA2PipeState: string | undefined;
  routeA2DashOffset: number | undefined;
  carrierMeasuredPos: { x: number; y: number } | undefined;
  carrierMeasuredStatus: string | undefined;
  carrierDemoPos: { x: number; y: number } | undefined;
  carrierDemoStatus: string | undefined;
  carrierDemoHasLayer: boolean;
  processTraceCount: number;
  visibleTraceRouteIds: string[];
  traceDashEnabled: boolean[];
  sceneTransitionCount: number;
  sceneSweepCount: number;
  sceneMaskCount: number;
  pumpSource: string | undefined;
  valveASource: string | undefined;
}

const ROUTE_IDS = [
  "route-main",
  "route-a1",
  "route-a2",
  "route-b1",
  "route-b2",
  "route-cross",
] as const;

export function readProcessStageState(handle: StageHandle): ProcessStageSnapshot {
  const { stage } = handle;
  const pumpGroup = findKonvaChildren(stage, "#pump")[0];
  const valveAGroup = findKonvaChildren(stage, "#valve-a")[0];
  const valveBGroup = findKonvaChildren(stage, "#valve-b")[0];
  const routeA2Group = findKonvaChildren(stage, "#route-a2")[0];
  const carrierMeasuredGroup = findKonvaChildren(stage, "#carrier-measured")[0];
  const carrierDemoGroup = findKonvaChildren(stage, "#carrier-demo")[0];

  const traces = findKonvaChildren(stage, ".process-trace");
  const visibleTraceRouteIds: string[] = [];
  for (const routeId of ROUTE_IDS) {
    const routeGroup = findKonvaChildren(stage, `#${routeId}`)[0];
    const routeTrace = findKonvaChildren(routeGroup, ".process-trace")[0];
    if (routeTrace && readKonvaVisible(routeTrace) !== false) {
      visibleTraceRouteIds.push(routeId);
    }
  }

  const pumpRot = readKonvaRotation(findKonvaChildren(pumpGroup, ".pump-impeller")[0]);
  const valveARot = readKonvaRotation(findKonvaChildren(valveAGroup, ".valve-handle")[0]);
  const valveBRot = readKonvaRotation(findKonvaChildren(valveBGroup, ".valve-handle")[0]);
  const routeA2Overlay = findKonvaChildren(routeA2Group, "Line")[1];
  const routeA2Offset = readKonvaDashOffset(routeA2Overlay);

  return {
    pumpImpellerRotation: pumpRot === undefined ? undefined : roundToMicro(pumpRot),
    pumpFeedback: readKonvaText(findKonvaChildren(pumpGroup, ".rotation-feedback")[0]),
    valveAHandleAngle: valveARot === undefined ? undefined : roundToMicro(valveARot),
    valveBHandleAngle: valveBRot === undefined ? undefined : roundToMicro(valveBRot),
    routeA2PipeState: readKonvaText(findKonvaChildren(routeA2Group, ".pipe-state")[0]),
    routeA2DashOffset: routeA2Offset === undefined ? undefined : roundToMicro(routeA2Offset),
    carrierMeasuredPos: readTravelCenter(handle, "carrier-measured", 22, 22),
    carrierMeasuredStatus: readKonvaText(
      findKonvaChildren(carrierMeasuredGroup, ".travel-status")[0],
    ),
    carrierDemoPos: readTravelCenter(handle, "carrier-demo", 18, 18),
    carrierDemoStatus: readKonvaText(findKonvaChildren(carrierDemoGroup, ".travel-status")[0]),
    carrierDemoHasLayer: findKonvaChildren(carrierDemoGroup, ".path-travel").length > 0,
    processTraceCount: traces.length,
    visibleTraceRouteIds,
    traceDashEnabled: traces.map((t) => Boolean((t as TransformableLike).dashEnabled?.())),
    sceneTransitionCount: findKonvaChildren(stage, ".scene-transition").length,
    sceneSweepCount: findKonvaChildren(stage, ".scene-sweep").length,
    sceneMaskCount: findKonvaChildren(stage, ".scene-mask").length,
    pumpSource: handle.inspectMotion?.("pump")?.source,
    valveASource: handle.inspectMotion?.("valve-a")?.source,
  };
}

export interface ProcessDemoCanonicalEdits {
  readonly valveAStep: SequenceStep;
  readonly carrierTravel: PathTravel;
}

export function getProcessDemoCanonicalEdits(doc: EditorDocument): ProcessDemoCanonicalEdits {
  const valveStep = doc.nodes.find((n) => n.id === "valve-a")?.sequence;
  const carrierTravel = doc.nodes.find((n) => n.id === "carrier-measured")?.motion?.travel;
  if (!valveStep) throw new Error("Expected sequence step on #valve-a");
  if (!carrierTravel || carrierTravel.mode !== "measured") {
    throw new Error("Expected measured path travel on #carrier-measured");
  }

  const editedStep = structuredClone(valveStep);
  editedStep.inputs[0]!.keyframes = [{ at: 500, value: 80, easing: "easeInOut" }];

  return {
    valveAStep: editedStep,
    carrierTravel: {
      ...carrierTravel,
      end: 80,
      offset: 8,
    },
  };
}

/**
 * Canonical edited process demo JSON for cross-shell parity:
 * - #valve-a keyframe moved from 1000 ms (cubic Bezier) to 500 ms (easeInOut)
 * - #carrier-measured I08 measured travel end 100 -> 80, offset 0 -> 8
 */
export function createCanonicalEditedProcessDemoJson(): string {
  const initial = createProcessDemoDocument();
  const editor = createHeadlessEditor({ initialDocument: initial });
  const edits = getProcessDemoCanonicalEdits(initial);
  editor.execute(createSetSequenceStepCommand("valve-a", edits.valveAStep));
  editor.execute(createSetTravelCommand("carrier-measured", edits.carrierTravel));
  return JSON.stringify(editor.exportDocument());
}

export interface ProcessReplaySample {
  readonly at: number;
  readonly valveAHandleAngle: number | undefined;
  readonly valveBHandleAngle: number | undefined;
  readonly routeA2PipeState: string | undefined;
  readonly carrierMeasuredPos: { x: number; y: number } | undefined;
  readonly carrierMeasuredStatus: string | undefined;
  readonly valveASource: string | undefined;
}

export function collectProcessSequenceReplaySamples(
  handle: StageHandle,
  doc: EditorDocument,
  times: readonly number[],
): ProcessReplaySample[] {
  const plan = planSequence(doc);
  if (plan.error || !Number.isFinite(plan.duration)) {
    throw new Error("Expected finite process sequence plan");
  }
  const frames = sequenceFrames(doc, plan.starts);
  return times.map((at) => {
    handle.seekSimulation(frames, at);
    const state = readProcessStageState(handle);
    return {
      at,
      valveAHandleAngle: state.valveAHandleAngle,
      valveBHandleAngle: state.valveBHandleAngle,
      routeA2PipeState: state.routeA2PipeState,
      carrierMeasuredPos: state.carrierMeasuredPos,
      carrierMeasuredStatus: state.carrierMeasuredStatus,
      valveASource: state.valveASource,
    };
  });
}
