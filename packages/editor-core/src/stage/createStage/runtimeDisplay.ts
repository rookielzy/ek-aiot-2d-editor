import Konva from "konva";

import type { MaterialRenderType, NodeInstance } from "../../types/schema";
import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import type {
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  NodeBindingValues,
} from "../../types/runtime";

import { formatBindingRuntimeText } from "../bindingText";
import type { NodeRenderRef } from "../types";

import {
  resolveRuntimeVisualRuleBlinkDimFactor,
  resolveRuntimeVisualRuleColor,
  resolveRuntimeVisualRuleOpacity,
  resolveRuntimeVisualRuleVisible,
} from "./runtimeVisualRules";

const NODE_BLINK_HALF_PERIOD_MS = 800 / 2;

const PIPE_FLOW_DEFAULT_SPEED_PX_PER_S = 120;
const PIPE_FLOW_SPEED_MAX_PX_PER_S = 2000;
const PIPE_FLOW_MAX_DELTA_MS = 50;

type FlowDirection = -1 | 1;
type FlowMovement = { direction: FlowDirection; speedPxPerS: number };

type BlinkState = { baseOpacity: number; dimFactor: number };

export interface RuntimeDisplayHandle {
  setBindingValues: (
    bindingValues: BindingValues,
    nodeBindingValues?: NodeBindingValues,
    nodeEnumLabels?: NodeBindingEnumLabels,
  ) => void;
  syncRuntimeNodeStyles: () => void;
  refreshBindingTexts: () => void;
  syncPipeFlowState: () => void;
  destroy: () => void;
}

export function createRuntimeDisplay(params: {
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  worldLayer: Konva.Layer;
  getMode: () => EditorModeValue;
  pipeFlowOverlayDash: number[];
}): RuntimeDisplayHandle {
  let destroyed = false;
  let bindingValues: BindingValues = {};
  let nodeBindingValues: NodeBindingValues | undefined;
  let nodeEnumLabels: NodeBindingEnumLabels | undefined;

  const pipeFlowOverlayDashTotal = params.pipeFlowOverlayDash.reduce(
    (sum, value) => sum + value,
    0,
  );

  let flowRaf = 0;
  let flowLastTs = 0;
  const movingFlowOverlays = new Map<Konva.Line, FlowMovement>();

  let blinkInterval = 0;
  let blinkPhaseOn = true;
  const blinkingGroups = new Map<Konva.Group, BlinkState>();

  function stopBlinkLoop(): void {
    if (blinkInterval) window.clearInterval(blinkInterval);
    blinkInterval = 0;
    blinkPhaseOn = true;
  }

  function startBlinkLoop(): void {
    if (blinkInterval) return;
    blinkInterval = window.setInterval(tickBlink, NODE_BLINK_HALF_PERIOD_MS);
  }

  function syncBlinkLoop(): void {
    const shouldRun = params.getMode() === EditorMode.DISPLAY && blinkingGroups.size > 0;
    if (!shouldRun) stopBlinkLoop();
    else startBlinkLoop();
  }

  function tickBlink(): void {
    if (destroyed) return;
    if (params.getMode() !== EditorMode.DISPLAY) {
      stopBlinkLoop();
      return;
    }
    if (blinkingGroups.size === 0) {
      stopBlinkLoop();
      return;
    }

    blinkPhaseOn = !blinkPhaseOn;
    for (const [group, state] of blinkingGroups) {
      group.opacity(state.baseOpacity * (blinkPhaseOn ? 1 : state.dimFactor));
    }

    if (movingFlowOverlays.size === 0) params.worldLayer.batchDraw();
  }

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

  function resolvePipeFlowDirection(node: NodeInstance): -1 | 0 | 1 {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return 0;

    const key = typeof geometry.flowBindingKey === "string" ? geometry.flowBindingKey.trim() : "";
    if (key.length === 0) return -1;

    const value = bindingValues[key];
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

    const key =
      typeof geometry.flowSpeedBindingKey === "string" ? geometry.flowSpeedBindingKey.trim() : "";
    if (key.length === 0) return 0;

    const raw = bindingValues[key];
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

  function syncRuntimeNodeStyles(): void {
    const display = params.getMode() === EditorMode.DISPLAY;
    const STATUS_STROKE_WIDTH = 4;
    blinkingGroups.clear();

    for (const [nodeId, render] of params.nodeIdToRender) {
      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      const renderType = params.resolveRenderTypeForNodeType(node.type);
      if (!renderType || renderType === "pipe_path") continue;

      const nodeValues =
        nodeBindingValues && Object.prototype.hasOwnProperty.call(nodeBindingValues, nodeId)
          ? nodeBindingValues[nodeId]
          : undefined;
      const visibleOverride = display
        ? resolveRuntimeVisualRuleVisible(bindingValues, node, nodeValues)
        : null;
      const opacityOverride = display
        ? resolveRuntimeVisualRuleOpacity(bindingValues, node, nodeValues)
        : null;
      const visibleBase = visibleOverride ?? node.visual.visible;
      const opacityBase = opacityOverride ?? node.visual.opacity;

      let opacityFinal = opacityBase;
      if (display && visibleBase) {
        const dimFactor = resolveRuntimeVisualRuleBlinkDimFactor(bindingValues, node, nodeValues);
        if (dimFactor !== null && dimFactor < 1) {
          blinkingGroups.set(render.group, { baseOpacity: opacityBase, dimFactor });
          opacityFinal = opacityBase * (blinkPhaseOn ? 1 : dimFactor);
        }
      }

      render.group.visible(visibleBase);
      render.group.opacity(opacityFinal);

      const fillOverride = display
        ? resolveRuntimeVisualRuleColor(bindingValues, node, "fill", nodeValues)
        : null;
      const strokeOverride = display
        ? resolveRuntimeVisualRuleColor(bindingValues, node, "stroke", nodeValues)
        : null;

      if (renderType === "image" || renderType === "svg") {
        const statusFillRect = render.statusFillRect;
        if (statusFillRect instanceof Konva.Rect) {
          if (fillOverride) {
            statusFillRect.fill(fillOverride);
            statusFillRect.visible(true);
          } else {
            statusFillRect.visible(false);
          }
        }

        const statusStrokeRect = render.statusStrokeRect;
        if (statusStrokeRect instanceof Konva.Rect) {
          if (strokeOverride) {
            statusStrokeRect.stroke(strokeOverride);
            statusStrokeRect.strokeWidth(Math.max(STATUS_STROKE_WIDTH, node.visual.strokeWidth));
            statusStrokeRect.visible(true);
          } else {
            statusStrokeRect.visible(false);
          }
        }
        continue;
      }

      if (!(render.primaryShape instanceof Konva.Shape)) continue;

      const fillColor = fillOverride ?? node.visual.fill;
      render.primaryShape.fill(fillColor);

      if (renderType === "text") continue;

      const strokeColor = strokeOverride ?? node.visual.stroke;
      render.primaryShape.stroke(strokeColor);
    }

    syncBlinkLoop();
  }

  function refreshBindingTexts(): void {
    const mode = params.getMode();
    for (const [nodeId, render] of params.nodeIdToRender) {
      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      const deviceId = node.businessData.deviceInfo.deviceId;
      const nodeValues =
        nodeBindingValues && Object.prototype.hasOwnProperty.call(nodeBindingValues, nodeId)
          ? nodeBindingValues[nodeId]
          : undefined;
      const labels =
        nodeEnumLabels && Object.prototype.hasOwnProperty.call(nodeEnumLabels, nodeId)
          ? nodeEnumLabels[nodeId]
          : undefined;
      for (const bindingRef of render.bindingTextRefs) {
        bindingRef.textShape.text(
          formatBindingRuntimeText({
            mode,
            deviceId,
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
  ): void {
    bindingValues = nextBindingValues;
    nodeBindingValues = nextNodeBindingValues;
    nodeEnumLabels = nextNodeEnumLabels;
    syncPipeFlowState();
    syncRuntimeNodeStyles();
    refreshBindingTexts();
  }

  function destroy(): void {
    destroyed = true;
    stopFlowLoop();
    stopBlinkLoop();
  }

  return {
    setBindingValues,
    syncRuntimeNodeStyles,
    refreshBindingTexts,
    syncPipeFlowState,
    destroy,
  };
}
