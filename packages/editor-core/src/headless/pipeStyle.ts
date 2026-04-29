import type { NodeInstance, PipeGeometryData } from "../types/schema";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

type FlowValueList = NonNullable<PipeGeometryData["flowActiveValues"]>;

function areFlowValueListsEqual(
  left: FlowValueList | undefined,
  right: FlowValueList | undefined,
): boolean {
  if (!left || left.length === 0) return !right || right.length === 0;
  if (!right || right.length === 0) return false;
  if (left.length !== right.length) return false;
  for (const [index, value] of left.entries()) {
    if (right[index] !== value) return false;
  }
  return true;
}

function normalizeFlowValues(values: FlowValueList): FlowValueList | undefined {
  const next: Array<string | number | boolean> = [];
  for (const value of values) {
    if (typeof value === "number") {
      if (!Number.isFinite(value)) continue;
      next.push(value);
      continue;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length === 0) continue;
      next.push(trimmed);
      continue;
    }
    next.push(value);
  }
  return next.length > 0 ? next : undefined;
}

export function patchPipeGeometryStyle(
  state: HeadlessState,
  params: {
    id: string;
    patch: Partial<
      Pick<
        PipeGeometryData,
        | "dashed"
        | "cornerRadius"
        | "arrowStart"
        | "arrowEnd"
        | "flowEnabled"
        | "flowBindingKey"
        | "flowActiveValues"
        | "flowReverseValues"
        | "flowSpeedMode"
        | "flowSpeed"
        | "flowSpeedBindingKey"
      >
    >;
  },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node || node.type !== "pipe_path") return;

  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return;

  const patch = params.patch;
  const nextGeometry: PipeGeometryData = { ...geometry };

  let changed = false;

  if (typeof patch.dashed === "boolean" && patch.dashed !== nextGeometry.dashed) {
    nextGeometry.dashed = patch.dashed;
    changed = true;
  }

  if (typeof patch.cornerRadius === "number" && Number.isFinite(patch.cornerRadius)) {
    const nextCornerRadius = patch.cornerRadius <= 0 ? 0 : 1;
    if (nextCornerRadius !== nextGeometry.cornerRadius) {
      nextGeometry.cornerRadius = nextCornerRadius;
      changed = true;
    }
  }

  if (typeof patch.arrowStart === "boolean" && patch.arrowStart !== nextGeometry.arrowStart) {
    nextGeometry.arrowStart = patch.arrowStart;
    changed = true;
  }

  if (typeof patch.arrowEnd === "boolean" && patch.arrowEnd !== nextGeometry.arrowEnd) {
    nextGeometry.arrowEnd = patch.arrowEnd;
    changed = true;
  }

  if (typeof patch.flowEnabled === "boolean" && patch.flowEnabled !== nextGeometry.flowEnabled) {
    nextGeometry.flowEnabled = patch.flowEnabled;
    changed = true;
  }

  if (typeof patch.flowBindingKey === "string") {
    const trimmed = patch.flowBindingKey.trim();
    const nextFlowBindingKey = trimmed.length > 0 ? trimmed : undefined;
    if (nextFlowBindingKey !== nextGeometry.flowBindingKey) {
      nextGeometry.flowBindingKey = nextFlowBindingKey;
      changed = true;
    }
  }

  if (patch.flowActiveValues !== undefined) {
    const nextFlowActiveValues = normalizeFlowValues(patch.flowActiveValues);
    if (!areFlowValueListsEqual(nextFlowActiveValues, nextGeometry.flowActiveValues)) {
      nextGeometry.flowActiveValues = nextFlowActiveValues;
      changed = true;
    }
  }

  if (patch.flowReverseValues !== undefined) {
    const nextFlowReverseValues = normalizeFlowValues(patch.flowReverseValues);
    if (!areFlowValueListsEqual(nextFlowReverseValues, nextGeometry.flowReverseValues)) {
      nextGeometry.flowReverseValues = nextFlowReverseValues;
      changed = true;
    }
  }

  if ("flowSpeedMode" in patch) {
    const nextFlowSpeedMode = patch.flowSpeedMode === "value" ? "value" : undefined;
    if (nextFlowSpeedMode !== nextGeometry.flowSpeedMode) {
      nextGeometry.flowSpeedMode = nextFlowSpeedMode;
      changed = true;
    }
  }

  if ("flowSpeed" in patch) {
    const nextFlowSpeed =
      typeof patch.flowSpeed === "number" && Number.isFinite(patch.flowSpeed)
        ? clampFloat(patch.flowSpeed, 0, 2000)
        : undefined;
    if (nextFlowSpeed !== nextGeometry.flowSpeed) {
      nextGeometry.flowSpeed = nextFlowSpeed;
      changed = true;
    }
  }

  if (typeof patch.flowSpeedBindingKey === "string") {
    const trimmed = patch.flowSpeedBindingKey.trim();
    const nextFlowSpeedBindingKey = trimmed.length > 0 ? trimmed : undefined;
    if (nextFlowSpeedBindingKey !== nextGeometry.flowSpeedBindingKey) {
      nextGeometry.flowSpeedBindingKey = nextFlowSpeedBindingKey;
      changed = true;
    }
  }

  if (!changed) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = { ...node, geometryData: nextGeometry };
  state.nodes.splice(index, 1, nextNode);
}
