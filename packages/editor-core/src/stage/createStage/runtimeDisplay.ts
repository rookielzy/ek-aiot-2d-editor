import Konva from "konva";

import type { NodeInstance, PipeDataFieldBinding } from "../../types/schema";
import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import type {
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  NodeBindingValues,
  PipeBindingValues,
} from "../../types/runtime";

import { formatBindingRuntimeText } from "../bindingText";
import type { EditBindingOverlaysPayload } from "./publicTypes";
import type { NodeRenderRef } from "../types";

const PIPE_FLOW_DEFAULT_SPEED_PX_PER_S = 120;
const PIPE_FLOW_SPEED_MAX_PX_PER_S = 2000;
const PIPE_FLOW_MAX_DELTA_MS = 50;

type FlowDirection = -1 | 1;
type FlowMovement = { direction: FlowDirection; speedPxPerS: number };

export interface RuntimeDisplayHandle {
  setBindingValues: (
    bindingValues: BindingValues,
    nodeBindingValues?: NodeBindingValues,
    nodeEnumLabels?: NodeBindingEnumLabels,
    pipeBindingValues?: PipeBindingValues,
  ) => void;
  refreshBindingTexts: () => void;
  syncPipeFlowState: () => void;
  destroy: () => void;
}

function buildPipeFallbackKey(binding: PipeDataFieldBinding): string | null {
  const deviceId = binding.deviceId.trim();
  const propertyId = binding.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;
  return `${deviceId}:${propertyId}`;
}

export function createRuntimeDisplay(params: {
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  worldLayer: Konva.Layer;
  getMode: () => EditorModeValue;
  getEditPreview?: () => EditBindingOverlaysPayload | null;
  pipeFlowOverlayDash: number[];
}): RuntimeDisplayHandle {
  let destroyed = false;
  let bindingValues: BindingValues = {};
  let nodeBindingValues: NodeBindingValues | undefined;
  let nodeEnumLabels: NodeBindingEnumLabels | undefined;
  let pipeBindingValues: PipeBindingValues | undefined;

  const pipeFlowOverlayDashTotal = params.pipeFlowOverlayDash.reduce(
    (sum, value) => sum + value,
    0,
  );

  let flowRaf = 0;
  let flowLastTs = 0;
  const movingFlowOverlays = new Map<Konva.Line, FlowMovement>();

  function stopFlowLoop(): void {
    if (flowRaf) cancelAnimationFrame(flowRaf);
    flowRaf = 0;
    flowLastTs = 0;
    movingFlowOverlays.clear();
  }

  function startFlowLoop(): void {
    if (flowRaf) return;
    flowLastTs = 0;
    flowRaf = requestAnimationFrame(tickFlow);
  }

  function tickFlow(ts: number): void {
    flowRaf = 0;
    if (destroyed) return;
    if (params.getMode() !== EditorMode.DISPLAY) return;
    if (movingFlowOverlays.size === 0) return;

    const deltaMs = flowLastTs ? Math.min(ts - flowLastTs, PIPE_FLOW_MAX_DELTA_MS) : 16;
    flowLastTs = ts;
    const delta = deltaMs / 1000;

    for (const [overlay, movement] of movingFlowOverlays) {
      const offsetStep = movement.speedPxPerS * delta;
      const direction = movement.direction;
      if (pipeFlowOverlayDashTotal > 0) {
        let nextOffset = overlay.dashOffset() + direction * offsetStep;
        nextOffset %= pipeFlowOverlayDashTotal;
        if (nextOffset < 0) nextOffset += pipeFlowOverlayDashTotal;
        overlay.dashOffset(nextOffset);
      } else {
        overlay.dashOffset(overlay.dashOffset() + direction * offsetStep);
      }
    }

    params.worldLayer.batchDraw();
    if (params.getMode() !== EditorMode.DISPLAY) return;
    if (movingFlowOverlays.size === 0) return;
    flowRaf = requestAnimationFrame(tickFlow);
  }

  function isValueInList(
    value: BindingRuntimeValue | undefined,
    list: Array<string | number | boolean> | undefined,
  ): boolean {
    if (!list || list.length === 0) return false;
    if (value === null || value === undefined) return false;
    if (typeof value === "number" && !Number.isFinite(value)) return false;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
      return false;
    return list.some((item) => item === value);
  }

  function resolvePipeFieldValue(
    nodeId: string,
    field: "flow" | "speed",
    binding: PipeDataFieldBinding,
  ): BindingRuntimeValue | undefined {
    if (
      pipeBindingValues !== undefined &&
      Object.prototype.hasOwnProperty.call(pipeBindingValues, nodeId)
    ) {
      return pipeBindingValues[nodeId]?.[field];
    }
    const fallbackKey = buildPipeFallbackKey(binding);
    if (!fallbackKey) return undefined;
    return Object.prototype.hasOwnProperty.call(bindingValues, fallbackKey)
      ? bindingValues[fallbackKey]
      : undefined;
  }

  function resolvePipeFlowDirection(node: NodeInstance): -1 | 0 | 1 {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return 0;

    const flowBinding = geometry.flowBinding;
    if (!flowBinding) return -1;

    const value = resolvePipeFieldValue(node.id, "flow", flowBinding);
    if (isValueInList(value, geometry.flowReverseValues)) return 1;
    if (isValueInList(value, geometry.flowActiveValues)) return -1;
    return 0;
  }

  function clampNumber(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  function resolvePipeFlowSpeedPxPerS(node: NodeInstance): number {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return 0;

    const mode = geometry.flowSpeedMode === "value" ? "value" : "fixed";
    const configured = geometry.flowSpeed;
    const maxOrFixed =
      typeof configured === "number" && Number.isFinite(configured)
        ? configured
        : PIPE_FLOW_DEFAULT_SPEED_PX_PER_S;
    const cappedMaxOrFixed = clampNumber(maxOrFixed, 0, PIPE_FLOW_SPEED_MAX_PX_PER_S);

    if (mode === "fixed") return cappedMaxOrFixed;

    const speedBinding = geometry.flowSpeedBinding;
    if (!speedBinding) return 0;

    const raw = resolvePipeFieldValue(node.id, "speed", speedBinding);
    if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
    return clampNumber(raw, 0, cappedMaxOrFixed);
  }

  function syncPipeFlowState(): void {
    movingFlowOverlays.clear();

    const showOverlay = params.getMode() === EditorMode.DISPLAY;
    for (const [id, render] of params.nodeIdToRender) {
      const overlay = render.flowOverlay;
      if (!(overlay instanceof Konva.Line)) continue;

      const node = params.nodeIdToNode.get(id);
      if (!node || node.type !== "pipe_path") {
        overlay.visible(false);
        continue;
      }

      const geometry = node.geometryData;
      const enabled = geometry?.kind === "pipe_path" && geometry.flowEnabled === true;
      const active = showOverlay && enabled && node.visual.visible === true;
      overlay.visible(active);
      if (!active) continue;

      const direction = resolvePipeFlowDirection(node);
      if (direction !== -1 && direction !== 1) continue;

      const speedPxPerS = resolvePipeFlowSpeedPxPerS(node);
      if (speedPxPerS <= 0) continue;
      movingFlowOverlays.set(overlay, { direction, speedPxPerS });
    }

    const shouldRun = params.getMode() === EditorMode.DISPLAY && movingFlowOverlays.size > 0;
    if (!shouldRun) stopFlowLoop();
    else startFlowLoop();
  }

  function refreshBindingTexts(): void {
    const mode = params.getMode();
    const preview = params.getEditPreview?.();
    const values = mode === EditorMode.DISPLAY ? nodeBindingValues : preview?.editPreviewValues;
    const enums = mode === EditorMode.DISPLAY ? nodeEnumLabels : preview?.editPreviewEnumLabels;
    for (const [nodeId, render] of params.nodeIdToRender) {
      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      const nodeValues =
        values && Object.prototype.hasOwnProperty.call(values, nodeId) ? values[nodeId] : undefined;
      const labels =
        enums && Object.prototype.hasOwnProperty.call(enums, nodeId) ? enums[nodeId] : undefined;
      for (const bindingRef of render.bindingTextRefs) {
        bindingRef.textShape.text(
          formatBindingRuntimeText({
            mode,
            binding: bindingRef.binding,
            bindingValues,
            nodeValues,
            nodeEnumLabels: labels,
          }),
        );
      }
    }

    params.worldLayer.batchDraw();
  }

  function setBindingValues(
    nextBindingValues: BindingValues,
    nextNodeBindingValues?: NodeBindingValues,
    nextNodeEnumLabels?: NodeBindingEnumLabels,
    nextPipeBindingValues?: PipeBindingValues,
  ): void {
    bindingValues = nextBindingValues;
    nodeBindingValues = nextNodeBindingValues;
    nodeEnumLabels = nextNodeEnumLabels;
    pipeBindingValues = nextPipeBindingValues;
    syncPipeFlowState();
    refreshBindingTexts();
  }

  function destroy(): void {
    destroyed = true;
    stopFlowLoop();
  }

  return {
    setBindingValues,
    refreshBindingTexts,
    syncPipeFlowState,
    destroy,
  };
}
