import { ZH_CN_MESSAGES } from "../../../i18n/messages";
import type { NodeInstance, PipeGeometryData, PipePoint } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { clampFloat } from "../clamp";
import { normalizePipeWorldPoints } from "../pipe";

export function addPipeFromWorldPoints(
  this: EditorStore,
  params: { points: PipePoint[]; name?: string },
): string | null {
  const normalized = normalizePipeWorldPoints(params.points);
  if (!normalized) return null;

  const maxZIndex = this.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );
  const node: NodeInstance = {
    id: crypto.randomUUID(),
    type: "pipe_path",
    name: params.name ?? ZH_CN_MESSAGES.defaults.pipeName,
    visual: {
      x: normalized.visual.x,
      y: normalized.visual.y,
      width: normalized.visual.width,
      height: normalized.visual.height,
      rotation: 0,
      zIndex: maxZIndex + 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: normalized.localPoints,
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };

  this.captureHistoryCheckpoint({ mergeKey: null });
  this.nodes.push(node);
  return node.id;
}

export function patchPipeFromWorldPoints(
  this: EditorStore,
  params: { id: string; pointsWorld: PipePoint[] },
): void {
  const index = this.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node) return;
  if (node.type !== "pipe_path") return;

  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return;

  const normalized = normalizePipeWorldPoints(params.pointsWorld);
  if (!normalized) return;

  const nextGeometryPoints = normalized.localPoints;

  let geometryChanged = geometry.points.length !== nextGeometryPoints.length;
  if (!geometryChanged) {
    for (const [i, prevPoint] of geometry.points.entries()) {
      const nextPoint = nextGeometryPoints[i];
      if (!nextPoint) {
        geometryChanged = true;
        break;
      }
      if (prevPoint.x !== nextPoint.x || prevPoint.y !== nextPoint.y) {
        geometryChanged = true;
        break;
      }
    }
  }

  const prevVisual = node.visual;
  const nextVisualBase = normalized.visual;
  const visualChanged =
    prevVisual.x !== nextVisualBase.x ||
    prevVisual.y !== nextVisualBase.y ||
    prevVisual.width !== nextVisualBase.width ||
    prevVisual.height !== nextVisualBase.height;

  if (!geometryChanged && !visualChanged) return;

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    visual: { ...node.visual, ...normalized.visual },
    geometryData: { ...geometry, points: nextGeometryPoints },
  };
  this.nodes.splice(index, 1, nextNode);
}

export function patchPipeGeometryStyle(
  this: EditorStore,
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
  const index = this.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node || node.type !== "pipe_path") return;

  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return;

  const patch = params.patch;
  const nextGeometry: PipeGeometryData = { ...geometry };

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

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode: NodeInstance = { ...node, geometryData: nextGeometry };
  this.nodes.splice(index, 1, nextNode);
}
