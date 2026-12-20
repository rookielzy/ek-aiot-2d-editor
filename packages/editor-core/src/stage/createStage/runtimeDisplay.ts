import Konva from "konva";

import { createStylePlayback } from "./stylePlayback";
import { createBodyPlayback } from "./bodyPlayback";
import { rotationProperty } from "../../types/schema";
import { createRotationPlayback } from "./rotationPlayback";
import type { StageUiMessages } from "../types";
import type { CanvasConfig, NodeInstance, PipeDataFieldBinding } from "../../types/schema";
import { EditorMode, type EditorMode as EditorModeValue } from "../../types/interaction";
import type {
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  FeedbackIssues,
  NodeBindingValues,
  PipeBindingValues,
} from "../../types/runtime";

import { resolvePipeFlowVelocity } from "../../runtime/pipeFlow";
import { createPlaybackClock } from "./playbackClock";
import { formatBindingRuntimeText } from "../bindingText";
import type {
  CreateStageOptions,
  StageHandle,
  EditBindingOverlaysPayload,
  MotionPreview,
} from "./publicTypes";
import type { NodeRenderRef } from "../types";

export interface RuntimeDisplayHandle {
  clearStyles: () => void;
  setMotionPreview: StageHandle["setMotionPreview"];
  setMotionPaused: (paused: boolean) => void;
  setBindingValues: (
    bindingValues: BindingValues,
    nodeBindingValues?: NodeBindingValues,
    nodeEnumLabels?: NodeBindingEnumLabels,
    pipeBindingValues?: PipeBindingValues,
    feedbackIssues?: FeedbackIssues,
  ) => void;
  refreshBindingTexts: () => void;
  syncMotionState: () => void;
  destroy: () => void;
}

function buildPipeFallbackKey(binding: PipeDataFieldBinding): string | null {
  const deviceId = binding.deviceId.trim();
  const propertyId = binding.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;
  return `${deviceId}:${propertyId}`;
}

export function createRuntimeDisplay(params: {
  onRotationEnd?: CreateStageOptions["onRotationEnd"];
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  worldLayer: Konva.Layer;
  uiLayer: Konva.Layer;
  getCanvas: () => CanvasConfig;
  getUiMessages: () => StageUiMessages;
  getMode: () => EditorModeValue;
  getEditPreview?: () => EditBindingOverlaysPayload | null;
  pipeFlowOverlayDash: number[];
}): RuntimeDisplayHandle {
  let destroyed = false;
  let feedbackIssues: FeedbackIssues = {};
  let paused = false;
  let preview: MotionPreview | null = null;
  let bindingValues: BindingValues = {};
  let nodeBindingValues: NodeBindingValues | undefined;
  let nodeEnumLabels: NodeBindingEnumLabels | undefined;
  let pipeBindingValues: PipeBindingValues | undefined;

  const pipeFlowOverlayDashTotal = params.pipeFlowOverlayDash.reduce(
    (sum, value) => sum + value,
    0,
  );

  const movingFlowOverlays = new Map<Konva.Line, number>();
  const styles = createStylePlayback();
  const transforms = createBodyPlayback();
  const rotation = createRotationPlayback(params.uiLayer, params.onRotationEnd);
  const clock = createPlaybackClock((delta) => {
    const seconds = delta * (preview?.rate ?? 1);
    styles.advance(seconds);
    transforms.advance(seconds);
    if (rotation.advance(seconds)) syncClock();
    if (!seconds) return;
    for (const [overlay, velocity] of movingFlowOverlays) {
      // Konva moves the dash pattern forward for a decreasing offset.
      let offset = overlay.dashOffset() - velocity * seconds;
      if (pipeFlowOverlayDashTotal > 0) {
        offset %= pipeFlowOverlayDashTotal;
        if (offset < 0) offset += pipeFlowOverlayDashTotal;
      }
      overlay.dashOffset(offset);
    }
    params.worldLayer.batchDraw();
  });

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

  function syncClock(): void {
    clock.setRunning(
      !(preview?.paused ?? paused) &&
        (styles.active() ||
          movingFlowOverlays.size > 0 ||
          transforms.active() ||
          rotation.isMoving()),
    );
  }

  function clearPreview() {
    clock.setRunning(false);
    for (const overlay of movingFlowOverlays.keys()) overlay.dashOffset(0);
    styles.reset();
    transforms.clear();
    rotation.clear();
    preview = null;
  }

  function setMotionPreview(next: MotionPreview | null, action?: "trigger" | "stop") {
    if (destroyed || params.getMode() !== EditorMode.EDIT) return;
    if (preview && preview.nodeId !== next?.nodeId) clearPreview();
    preview = next;
    syncMotionState();
    if (action && preview) {
      const node = params.nodeIdToNode.get(preview.nodeId);
      if (node) {
        if (preview.transform) transforms.control(node, action);
        else rotation.control(node, action);
      }
      syncClock();
    }
    params.worldLayer.batchDraw();
    params.uiLayer.batchDraw();
  }

  function syncMotionState(): void {
    if (destroyed) return;
    if (
      preview &&
      (params.getMode() !== EditorMode.EDIT ||
        !params.nodeIdToNode.has(preview.nodeId) ||
        (preview.rotation && params.nodeIdToNode.get(preview.nodeId)?.type !== "rect") ||
        (!("styles" in preview) &&
          !preview.rotation?.feedback &&
          !rotationProperty(preview.rotation) &&
          params.getCanvas().motion?.purpose !== "process"))
    )
      clearPreview();
    if (
      params.getCanvas().motion?.purpose === "process" &&
      (preview || params.getMode() !== EditorMode.EDIT)
    )
      transforms.sync(params.nodeIdToNode, params.nodeIdToRender, preview);
    else transforms.clear();
    if (params.getMode() === EditorMode.EDIT && !preview) rotation.clear();
    else
      rotation.sync(
        params.getCanvas(),
        params.nodeIdToNode,
        params.nodeIdToRender,
        params.getUiMessages(),
        preview,
        transforms.active(),
        transforms.replacesRotation,
        params.getMode() === EditorMode.DISPLAY
          ? { values: nodeBindingValues, issues: feedbackIssues }
          : undefined,
      );
    syncStylesAndPipeFlow();
  }

  function syncStylesAndPipeFlow(): void {
    if (destroyed) return;
    if (params.getMode() === EditorMode.DISPLAY || (preview && "styles" in preview))
      styles.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        params.getUiMessages(),
        preview,
        nodeBindingValues,
        !!preview || params.getCanvas().motion?.purpose === "process",
      );
    else styles.reset();
    movingFlowOverlays.clear();

    const showOverlay = params.getMode() === EditorMode.DISPLAY;
    if (!showOverlay) paused = false;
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
      const trial =
        preview?.scope === "canvas" &&
        enabled &&
        !geometry.flowBinding &&
        !geometry.flowSpeedBinding;
      const active = (showOverlay || trial) && enabled && node.visual.visible === true;
      overlay.visible(active);
      if (preview && !active) overlay.dashOffset(0);
      if (!active) continue;

      const velocity = resolvePipeFlowVelocity(geometry, {
        flow: geometry.flowBinding && resolvePipeFieldValue(id, "flow", geometry.flowBinding),
        speed:
          geometry.flowSpeedBinding &&
          resolvePipeFieldValue(id, "speed", geometry.flowSpeedBinding),
      });
      if (velocity !== 0) movingFlowOverlays.set(overlay, velocity);
    }
    syncClock();
  }

  function setMotionPaused(next: boolean): void {
    if (destroyed || paused === next || params.getMode() !== EditorMode.DISPLAY) return;
    paused = next;
    syncClock();
  }

  function refreshBindingTexts(): void {
    const mode = params.getMode();
    const bindingPreview = params.getEditPreview?.();
    const values =
      mode === EditorMode.DISPLAY ? nodeBindingValues : bindingPreview?.editPreviewValues;
    const enums =
      mode === EditorMode.DISPLAY ? nodeEnumLabels : bindingPreview?.editPreviewEnumLabels;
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
    nextIssues: FeedbackIssues = {},
  ): void {
    bindingValues = nextBindingValues;
    nodeBindingValues = nextNodeBindingValues;
    nodeEnumLabels = nextNodeEnumLabels;
    pipeBindingValues = nextPipeBindingValues;
    feedbackIssues = nextIssues;
    if (params.getMode() === EditorMode.DISPLAY)
      rotation.updateReadings({ values: nodeBindingValues, issues: feedbackIssues });
    syncStylesAndPipeFlow();
    refreshBindingTexts();
  }

  function destroy(): void {
    destroyed = true;
    clock.setRunning(false);
    styles.reset();
    transforms.clear();
    rotation.clear();
    movingFlowOverlays.clear();
  }

  return {
    clearStyles: styles.clear,
    setMotionPreview,
    setMotionPaused,
    setBindingValues,
    refreshBindingTexts,
    syncMotionState,
    destroy,
  };
}
