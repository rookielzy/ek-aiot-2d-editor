import { createProcessPlayback } from "./processPlayback";
import { createFramePlayback } from "./framePlayback";
import { createCustomPlayback } from "./customPlayback";
import { observeMotionEffects } from "../../runtime/customEffect";
import { allowsIllustration } from "../../types/schema";
import { createEmphasisPlayback } from "./emphasis";
import { createTransitions } from "./meter";
import { createMechanicalPlayback } from "./mechanical";
import { createFillPlayback } from "./rangeFill";
import { createTravelPlayback } from "./pathTravel";
import { createTracePlayback } from "./pathTrace";
import { createFlowPainter } from "./flowPaint";
import type { ConnectionRouteCrossingRendererHandle } from "./connectionRouteCrossings";
import Konva from "konva";
import { inspectMotion, type MotionSources } from "../../runtime/motionDiagnostics";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { usesLiveInput, viewerPreference } from "../../runtime/motionViewer";

import { createStylePlayback } from "./stylePlayback";
import { createBodyPlayback } from "./bodyPlayback";
import { motionInputs, rotationProperty } from "../../types/schema";
import { badge, createRotationPlayback } from "./rotationPlayback";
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

import { resolvePipeFlowState } from "../../runtime/pipeFlow";
import { createMotionQuality } from "./motionQuality";
import { createPlaybackClock } from "./playbackClock";
import { formatBindingRuntimeText } from "../bindingText";
import type {
  CreateStageOptions,
  StageHandle,
  EditBindingOverlaysPayload,
  HostAlarms,
  MotionViewer,
  MotionMetrics,
  MotionPreview,
} from "./publicTypes";
import type { NodeRenderRef } from "../types";

import { createEventPlayback } from "./eventPlayback";
export interface RuntimeDisplayHandle {
  getMotionMetrics: () => MotionMetrics;
  observeMotionMetrics: StageHandle["observeMotionMetrics"];
  inspectMotion: StageHandle["inspectMotion"];
  setMotionSources: StageHandle["setMotionSources"];
  motionEvents: StageHandle["motionEvents"];
  clearStyles: () => void;
  setMotionPreview: StageHandle["setMotionPreview"];
  seekSimulation: StageHandle["seekSimulation"];
  setMotionSimulation: StageHandle["setMotionSimulation"];
  setProcessTrace: NonNullable<StageHandle["setProcessTrace"]>;
  setMotionViewer: StageHandle["setMotionViewer"];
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

// Keep the running arrow away from the design endpoints, even on bent pipes.
function staticArrow(
  arrow: Konva.Arrow,
  points: number[],
  velocity: number,
  cuts?: ReadonlyMap<number, readonly number[]>,
) {
  let longest = 0;
  for (let i = 2; i < points.length; i += 2) {
    const x = points[i - 2]!,
      y = points[i - 1]!,
      dx = points[i]! - x,
      dy = points[i + 1]! - y;
    const length = Math.hypot(dx, dy);
    // Put the arrow on the longest uninterrupted section, away from bridge masks.
    let start = 0;
    const offsets = cuts?.get(i / 2 - 1);
    for (let j = 0; j <= (offsets?.length ?? 0); j++) {
      const end = offsets?.[j] ?? 1;
      const span = (end - start) * length;
      if (span > longest) {
        longest = span;
        const center = (start + end) / 2;
        const half = (Math.sign(velocity) * Math.min(0.3 * span, 10)) / length;
        arrow.points([
          x + dx * (center - half),
          y + dy * (center - half),
          x + dx * (center + half),
          y + dy * (center + half),
        ]);
      }
      start = end;
    }
  }
  arrow.visible(longest > 0);
}

function buildPipeFallbackKey(binding: PipeDataFieldBinding): string | null {
  const deviceId = binding.deviceId.trim();
  const propertyId = binding.propertyId.trim();
  if (deviceId.length === 0 || propertyId.length === 0) return null;
  return `${deviceId}:${propertyId}`;
}

export function createRuntimeDisplay(params: {
  imageCache?: import("../imageCache").ImageCacheHandle;
  resolveMaterialByType?: CreateStageOptions["resolveMaterialByType"];
  onRotationEnd?: CreateStageOptions["onRotationEnd"];
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  worldGroup: Konva.Group;
  worldLayer: Konva.Layer;
  uiLayer: Konva.Layer;
  getCanvas: () => CanvasConfig;
  getUiMessages: () => StageUiMessages;
  getMode: () => EditorModeValue;
  getEditPreview?: () => EditBindingOverlaysPayload | null;
  getTraceConnections?: () => readonly import("../../types/schema").TopologicalConnection[];
  routeCuts?: ConnectionRouteCrossingRendererHandle["cuts"];
}): RuntimeDisplayHandle {
  let destroyed = false;
  let feedbackIssues: FeedbackIssues = {};
  let diagnosticSources: MotionSources = {};
  let paused = false;
  let preview: MotionPreview | null = null;
  let bindingValues: BindingValues = {};
  let nodeBindingValues: NodeBindingValues | undefined;
  let nodeEnumLabels: NodeBindingEnumLabels | undefined;
  let pipeBindingValues: PipeBindingValues | undefined;

  let hostAlarms: HostAlarms = {};
  let viewer: MotionViewer = {};
  let mode = params.getMode();
  const quality = createMotionQuality(
    params.worldLayer,
    params.worldGroup,
    () =>
      destroyed || replay || preview?.paused
        ? 0
        : events.count() +
          Number(emphasis.active()) +
          styles.count() +
          movingFlowOverlays.size +
          rolls.count() +
          sequences.count() +
          custom.count() +
          mechanical.count() +
          fills.count() +
          Number(processTrace.active()) +
          Number(travel.active()) +
          traces.count() +
          transforms.count() +
          rotation.count(),
    onMotionPreferenceChange,
  );
  function simplified() {
    return quality.level !== "high";
  }
  function emphasisRate(id: string) {
    return quality.level === "performance" ? 0 : rate(id);
  }
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const illustrations = new Map<string, Konva.Text>();
  function onMotionPreferenceChange() {
    syncMotionState();
    refreshBindingTexts();
  }
  media?.addEventListener?.("change", onMotionPreferenceChange);
  function motionMode(id: string) {
    const local = viewerPreference(viewer, id);
    if (quality.level === "static" || viewer.mode === "static" || local.mode === "static")
      return "static";
    if (media?.matches || viewer.mode === "reduced" || local.mode === "reduced") return "reduced";
    return "full";
  }
  function rate(id: string, measured = false) {
    return quality.level === "transitions" ? 0 : transitionRate(id, measured);
  }
  function transitionRate(id: string, measured = false) {
    const local = viewerPreference(viewer, id);
    const preference = motionMode(id);
    if (paused || viewer.paused || local.paused || preference === "static") return 0;
    if (!measured && preference === "reduced") return 0;
    return local?.rate ?? viewer.rate ?? 1;
  }
  let simulation: Parameters<StageHandle["setMotionSimulation"]>[0] = null;
  function uiMessages() {
    const ui = params.getUiMessages();
    if (!simulation) return ui;
    const labels = ui.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    return { ...ui, rotationFeedback: { ...labels, measured: labels.simulated } };
  }
  function values() {
    return simulation?.nodeBindingValues ?? nodeBindingValues;
  }
  function issues() {
    return simulation?.feedbackIssues ?? feedbackIssues;
  }
  let replay: Parameters<StageHandle["seekSimulation"]>[0] | undefined;
  let position = 0,
    cursor = 0;
  const keepActiveScene = () => mode !== EditorMode.EDIT && !preview;
  const seekSimulation: StageHandle["seekSimulation"] = (frames, at) => {
    if (destroyed || params.getMode() === EditorMode.DISPLAY || !Number.isFinite(at) || at < 0)
      return;
    if (replay !== frames || at < position) {
      const keepScene = keepActiveScene();
      if (keepScene) events.settleEntrance();
      clearPreview(keepScene);
      replay = frames;
      cursor = 0;
      rotation.setReplayTime(0);
      simulation = { nodeBindingValues: {}, feedbackIssues: {}, pipeBindingValues: {} };
      syncMotionState();
      refreshBindingTexts();
    }
    function apply(frame: NonNullable<typeof simulation>, time: number) {
      simulation = frame;
      rotation.updateReadings({ time, values: values(), issues: issues() });
      syncStylesAndPipeFlow();
      refreshBindingTexts();
    }
    // Use a packet-relative grid for accumulated motion. An exact sample used
    // to display an off-grid seek must not change the velocity of the next interval.
    function advance(end: number) {
      const packet = frames[cursor - 1];
      if (packet?.sample && position < end) {
        const step = packet.sampleStep ?? 20;
        let base = packet.at + Math.floor((position - packet.at) / step) * step;
        if (base !== position) apply(packet.sample(base), position);
        for (let i = 0; i < 2048 && base + step <= end; i++) {
          base += step;
          rotation.advanceReplay(base, tick);
          apply(packet.sample(base), base);
        }
      }
      rotation.advanceReplay(end, tick);
      position = end;
    }
    if (!cursor) position = 0;
    while (cursor < frames.length && frames[cursor]!.at <= at) {
      const { frame, at: time, sample } = frames[cursor]!;
      advance(time);
      cursor++;
      apply(sample?.(time) ?? frame, time);
    }
    advance(at);
    const active = frames[cursor - 1];
    if (active?.sample && active.at !== at) apply(active.sample(at), at);
  };
  function setMotionSimulation(next: typeof simulation) {
    if (destroyed || params.getMode() === EditorMode.DISPLAY || (!next && !simulation)) return;
    if (replay || !!next !== !!simulation || preview) clearPreview(keepActiveScene());
    simulation = next;
    syncMotionState();
    refreshBindingTexts();
  }
  function live() {
    if (simulation) return true;
    return usesLiveInput(mode, viewer.previewSource);
  }
  function setMotionViewer(next: MotionViewer, alarms?: HostAlarms) {
    if (destroyed || params.getMode() === EditorMode.EDIT) return;
    const wasLive = live();
    if (alarms) hostAlarms = alarms;
    viewer = next;
    quality.select(next.quality);
    if (wasLive !== live()) clearPreview();
    syncMotionState();
    refreshBindingTexts();
    quality.publish(true);
  }
  let previousFlow = new WeakMap<
    Konva.Line,
    { binding: PipeDataFieldBinding; direction: number }
  >();
  const movingFlowOverlays = new Map<Konva.Line, number>();
  const events = createEventPlayback(
    params,
    rate,
    syncClock,
    (id, sweep) =>
      allowsIllustration(params.getCanvas().motion?.purpose) &&
      motionMode(id) === "full" &&
      quality.level !== "transitions" &&
      (!sweep || quality.level !== "performance"),
  );
  const emphasis = createEmphasisPlayback(params.worldGroup, emphasisRate);
  const styles = createStylePlayback(emphasisRate, params);
  const configureFlow = createFlowPainter();
  const rolls = createTransitions();
  const sequences = createFramePlayback(
    params.resolveMaterialByType,
    transitionRate,
    () => params.worldLayer.batchDraw(),
    syncClock,
  );
  const custom = createCustomPlayback(
    rate,
    (id) => motionMode(id) !== "full" || quality.level === "transitions",
  );
  const unsubscribeEffects = observeMotionEffects(() => {
    syncCustom(false);
    syncClock();
    params.worldLayer.batchDraw();
  });
  const mechanical = createMechanicalPlayback(rate);
  const fills = createFillPlayback(
    (id) => (simplified() ? 0 : rate(id)),
    transitionRate,
    (id) => motionMode(id) !== "full",
  );
  const traces = createTracePlayback(
    (id) => (simplified() ? 0 : rate(id)),
    (id) => simplified() || motionMode(id) !== "full",
  );
  const travel = createTravelPlayback(rate);
  const transforms = createBodyPlayback(rate);
  const rotation = createRotationPlayback(
    params.uiLayer,
    rate,
    (...args) => {
      if (!simulation) params.onRotationEnd?.(...args);
    },
    params.resolveMaterialByType,
    params.imageCache,
    () => {
      syncClock();
      params.worldLayer.batchDraw();
    },
  );
  const processTrace = createProcessPlayback(
    params,
    (id) =>
      motionMode(id) !== "full" ||
      quality.level === "performance" ||
      quality.level === "transitions" ||
      !rate(id),
    syncClock,
  );
  const clock = createPlaybackClock(tick);
  function tick(delta: number) {
    if (!replay) quality.frame(delta * 1000);
    const seconds = delta * (preview?.rate ?? 1);
    if (!replay) events.advance(seconds);
    if (emphasis.advance(delta)) syncClock();
    styles.advance(seconds);
    transforms.advance(seconds);
    if (rotation.advance(seconds)) syncClock();
    if (!replay) processTrace.advance(delta * 1000);
    traces.advance(seconds);
    if (travel.active()) {
      travel.advance(seconds);
      if (!travel.active()) syncClock();
    }
    const active = fills.active() || rolls.active();
    fills.advance(seconds);
    if (replay || sequences.active()) {
      sequences.advance(seconds, !!replay);
      if (!replay && !sequences.active()) syncClock();
    }
    if (custom.advance(seconds)) syncClock();
    mechanical.advance(seconds);
    rolls.advance(seconds);
    if (active && !fills.active() && !rolls.active()) syncClock();
    if (!seconds) return;
    for (const [overlay, velocity] of movingFlowOverlays) {
      // Konva moves the dash pattern forward for a decreasing offset.
      let offset = overlay.dashOffset() - velocity * seconds;
      const pipeFlowOverlayDashTotal = overlay.dash().reduce((sum, n) => sum + n, 0);
      if (pipeFlowOverlayDashTotal > 0) {
        offset %= pipeFlowOverlayDashTotal;
        if (offset < 0) offset += pipeFlowOverlayDashTotal;
      }
      overlay.dashOffset(offset);
    }
    params.worldLayer.batchDraw();
  }

  function resolvePipeFieldValue(
    nodeId: string,
    field: "flow" | "speed",
    binding: PipeDataFieldBinding,
  ): BindingRuntimeValue | undefined {
    if (simulation) return simulation.pipeBindingValues[nodeId]?.[field];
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
    const running =
      !quality.suspended() &&
      !replay &&
      !(preview?.paused ?? paused) &&
      (events.active() ||
        emphasis.active() ||
        styles.active() ||
        movingFlowOverlays.size > 0 ||
        rolls.active() ||
        sequences.active() ||
        custom.count() > 0 ||
        mechanical.active() ||
        fills.active() ||
        processTrace.active() ||
        travel.active() ||
        traces.active() ||
        transforms.active() ||
        rotation.isMoving());
    quality.setRunning(running);
    clock.setRunning(running);
  }

  function clearPreview(keepScene = false) {
    travel.clear();
    replay = undefined;
    rotation.setReplayTime();
    if (!keepScene) events.exit();
    previousFlow = new WeakMap();
    clock.setRunning(false);
    for (const render of params.nodeIdToRender.values()) {
      if (render.flowOverlay instanceof Konva.Line) render.flowOverlay.dashOffset(0);
    }
    styles.reset();
    rolls.clear();
    sequences.clear();
    custom.clear();
    mechanical.clear();
    fills.clear();
    traces.clear();
    emphasis.clear();
    transforms.clear();
    rotation.clear();
    preview = null;
  }

  function setMotionPreview(next: MotionPreview | null, action?: "trigger" | "stop") {
    if (destroyed || params.getMode() !== EditorMode.EDIT) return;
    const updatePoints =
      !!simulation || (preview && "rangeFill" in preview) || (next && "rangeFill" in next);
    if (preview && preview.nodeId !== next?.nodeId) clearPreview();
    if (next && simulation) {
      clearPreview();
      simulation = null;
    }
    preview = next;
    syncMotionState();
    if (updatePoints) refreshBindingTexts();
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

  const sources: Konva.Text[] = [];
  function markSources() {
    for (const marker of sources) marker.getParent()?.destroy();
    sources.length = 0;
    const mixed = params.getCanvas().motion?.purpose === "mixed";
    if (!simulation && (!mixed || mode === EditorMode.EDIT)) return;
    const labels = params.getUiMessages().rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    for (const [id, node] of params.nodeIdToNode) {
      const group = params.nodeIdToRender.get(id)?.group;
      if (!group || !node.visual.visible) continue;
      const motion = node.motion;
      const bound =
        motionInputs(motion).some((i) => i.enabled && i.propertyId) ||
        motion?.mechanical?.enabled ||
        node.geometryData?.flowBinding ||
        node.geometryData?.flowSpeedBinding;
      const illustrated =
        motion?.events?.some((rule) => rule.effect && rule.enabled !== false) ||
        !!node.frameAsset ||
        (motion?.custom && !motionInputs({ custom: motion.custom }).length) ||
        (motion?.emphasis && motion.emphasis.enabled !== false) ||
        motion?.transform?.enabled ||
        (motion?.trace && motion.trace.enabled !== false) ||
        (motion?.rotation?.enabled &&
          !motionInputs({ rotation: motion.rotation }).some((i) => i.propertyId));
      const parts = [];
      if (bound)
        parts.push(simulation ? labels.simulated : live() ? labels.liveSource : labels.waiting);
      if (illustrated) parts.push(labels.illustrated);
      if (parts.length)
        sources.push(badge(group, { x: 0, y: -58 }, parts.join(" · "), "motion-source"));
    }
  }
  function syncMotionState(): void {
    processTrace.refresh();
    if (destroyed) return;
    if (mode !== params.getMode()) {
      clearPreview();
      simulation = null;
      mode = params.getMode();
      hostAlarms = {};
      viewer = {};
      quality.select();
      paused = false;
    }
    if (
      preview &&
      (params.getMode() !== EditorMode.EDIT ||
        !params.nodeIdToNode.has(preview.nodeId) ||
        (preview.rotation &&
          !preview.rotation.target &&
          params.nodeIdToNode.get(preview.nodeId)?.type !== "rect") ||
        (!("mechanical" in preview) &&
          !("rangeFill" in preview) &&
          !("styles" in preview) &&
          !preview.rotation?.feedback &&
          !preview.rotation?.directionInput &&
          !rotationProperty(preview.rotation) &&
          !allowsIllustration(params.getCanvas().motion?.purpose)))
    )
      clearPreview();
    events.detachScene();
    if (simulation || mode !== EditorMode.EDIT || preview?.scope === "canvas")
      travel.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        (id) => allowsIllustration(params.getCanvas().motion?.purpose) && motionMode(id) === "full",
      );
    else travel.clear();
    if (
      allowsIllustration(params.getCanvas().motion?.purpose) &&
      (simulation || preview || params.getMode() !== EditorMode.EDIT)
    )
      transforms.sync(params.nodeIdToNode, params.nodeIdToRender, preview);
    else transforms.clear();
    const wholeCanvas = !!simulation || mode !== EditorMode.EDIT || preview?.scope === "canvas";
    sequences.sync(
      params.nodeIdToNode,
      params.nodeIdToRender,
      (id) =>
        wholeCanvas &&
        allowsIllustration(params.getCanvas().motion?.purpose) &&
        quality.level !== "transitions" &&
        motionMode(id) === "full",
      uiMessages(),
    );
    if (allowsIllustration(params.getCanvas().motion?.purpose) && wholeCanvas)
      traces.sync(params.nodeIdToNode, params.nodeIdToRender);
    else traces.clear();
    if (params.getMode() === EditorMode.EDIT && !preview && !simulation) rotation.clear();
    else
      rotation.sync(
        params.getCanvas(),
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        preview,
        traces.hasIllustration() || transforms.hasIllustration(),
        transforms.replacesRotation,
        live() ? { values: values(), issues: issues() } : undefined,
      );
    if (wholeCanvas)
      emphasis.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        allowsIllustration(params.getCanvas().motion?.purpose),
        live() && !simulation ? hostAlarms : undefined,
      );
    else emphasis.clear();
    if (mode !== EditorMode.EDIT || preview?.scope === "canvas") events.sync();
    else events.exit();
    markSources();
    traces.advance(0);
    syncStylesAndPipeFlow(true);
  }

  function updateTravel() {
    travel.update(
      live() ? values() : undefined,
      live() ? issues() : {},
      simulation ? {} : diagnosticSources,
      uiMessages(),
    );
  }
  function syncCustom(readingsOnly: boolean) {
    if (simulation || mode !== EditorMode.EDIT || preview?.scope === "canvas") {
      custom.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        live() ? values() : undefined,
        allowsIllustration(params.getCanvas().motion?.purpose),
        live() ? issues() : {},
        readingsOnly,
      );
    } else custom.clear();
  }
  function syncStylesAndPipeFlow(refreshIllustrations = false): void {
    if (destroyed) return;
    if (simulation || mode !== EditorMode.EDIT || (preview && "styles" in preview))
      styles.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        preview,
        live() ? values() : undefined,
        !!preview || allowsIllustration(params.getCanvas().motion?.purpose),
        issues(),
      );
    else styles.reset();
    if (simulation || mode !== EditorMode.EDIT || preview)
      fills.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        preview,
        live() ? values() : undefined,
        issues(),
      );
    else fills.clear();
    if (!refreshIllustrations) {
      if (live()) mechanical.updateReadings(values(), issues());
    } else if (simulation || mode !== EditorMode.EDIT || preview)
      mechanical.sync(
        params.nodeIdToNode,
        params.nodeIdToRender,
        uiMessages(),
        preview,
        live() ? values() : undefined,
        issues(),
      );
    else mechanical.clear();
    updateTravel();
    syncCustom(!refreshIllustrations);
    movingFlowOverlays.clear();

    let budget = simplified() ? 0 : 512;
    const showOverlay = live();
    if (refreshIllustrations) {
      for (const marker of illustrations.values()) marker.getParent()?.destroy();
      illustrations.clear();
    }
    for (const [id, render] of params.nodeIdToRender) {
      const overlay = render.flowOverlay;
      if (!(overlay instanceof Konva.Line)) continue;

      render.flowArrow?.visible(false);
      const node = params.nodeIdToNode.get(id);
      if (!node?.geometryData) {
        overlay.visible(false);
        continue;
      }

      const geometry = node.geometryData;
      const enabled = geometry.flowEnabled === true;
      const trial =
        (preview?.scope === "canvas" || mode === EditorMode.PREVIEW) &&
        enabled &&
        geometry.flowSpeedMode !== "signed" &&
        !geometry.flowBinding &&
        !geometry.flowSpeedBinding;
      const active = (showOverlay || trial) && enabled && node.visual.visible === true;
      overlay.visible(active);
      if (preview && !active) overlay.dashOffset(0);
      if (!active) {
        previousFlow.delete(overlay);
        continue;
      }

      const signed = geometry.flowSpeedMode === "signed";
      const measured = signed || !!geometry.flowBinding;
      const inputs = {
        flow: signed
          ? undefined
          : geometry.flowBinding && resolvePipeFieldValue(id, "flow", geometry.flowBinding),
        speed:
          geometry.flowSpeedBinding &&
          resolvePipeFieldValue(id, "speed", geometry.flowSpeedBinding),
      };
      const binding = geometry.flowSpeedBinding;
      const previous = previousFlow.get(overlay);
      const continuing =
        previous &&
        binding &&
        previous.binding.connectionId === binding.connectionId &&
        previous.binding.deviceId === binding.deviceId &&
        previous.binding.propertyId === binding.propertyId;
      const { velocity, direction } = resolvePipeFlowState(
        geometry,
        inputs,
        continuing ? previous.direction : 0,
      );
      if (signed && binding && direction)
        previousFlow.set(overlay, {
          binding: continuing ? previous.binding : { ...binding },
          direction,
        });
      else previousFlow.delete(overlay);
      const factor = rate(id, measured);
      const labels = uiMessages().rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
      const reduced = motionMode(id) !== "full";
      const kind = geometry.flowStyle?.kind;
      const energy = signed && (kind === "glow" || kind === "particles" || kind === "pulse");
      const showReading = energy || !factor || reduced || !budget;
      if (refreshIllustrations) {
        const [x = 0, y = 0] = overlay.points();
        illustrations.set(
          id,
          badge(
            render.group,
            { x, y: y + 6 },
            measured ? "" : labels.illustrated,
            measured ? "pipe-state" : "pipe-illustration",
          ),
        );
      }
      if (!factor && direction && render.flowArrow)
        staticArrow(render.flowArrow, overlay.points(), direction, params.routeCuts?.get(id));
      if (measured) {
        const missingSpeed =
          (signed || geometry.flowSpeedMode === "value") && !Number.isFinite(inputs.speed);
        const waiting =
          missingSpeed ||
          (!signed &&
            (inputs.flow == null ||
              (typeof inputs.flow === "number" && !Number.isFinite(inputs.flow))));
        const status = waiting
          ? labels.waiting
          : direction > 0
            ? labels.flowForward
            : direction < 0
              ? labels.flowReverse
              : labels.flowStill;
        const marker = illustrations.get(id);
        marker?.text(
          showReading && Number.isFinite(inputs.speed) ? status + " · " + inputs.speed : status,
        );
        marker?.getParent()?.visible(showReading || waiting);
      } else if (geometry.flowSpeedMode === "value") {
        const reading = Number.isFinite(inputs.speed) ? inputs.speed : labels.waiting;
        illustrations
          .get(id)
          ?.text(
            showReading || !Number.isFinite(inputs.speed)
              ? labels.illustrated + " · " + reading
              : labels.illustrated,
          );
      }
      const speed = velocity * factor;
      budget -= configureFlow(
        overlay,
        geometry.flowStyle,
        velocity,
        reduced ? 0 : budget,
        refreshIllustrations,
      );
      if (speed) movingFlowOverlays.set(overlay, speed);
    }
    syncClock();
  }

  function setMotionPaused(next: boolean): void {
    if (destroyed || paused === next || params.getMode() !== EditorMode.DISPLAY) return;
    paused = next;
    syncMotionState();
    refreshBindingTexts();
  }

  function refreshBindingTexts(): void {
    const mode = params.getMode();
    rolls.reset();
    const messages = uiMessages().rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    const bindingPreview = params.getEditPreview?.();
    const values =
      simulation?.nodeBindingValues ??
      (live() ? nodeBindingValues : bindingPreview?.editPreviewValues);
    const enums = simulation
      ? undefined
      : live()
        ? nodeEnumLabels
        : bindingPreview?.editPreviewEnumLabels;
    for (const [nodeId, render] of params.nodeIdToRender) {
      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      const nodeValues =
        values && Object.prototype.hasOwnProperty.call(values, nodeId) ? values[nodeId] : undefined;
      const labels =
        enums && Object.prototype.hasOwnProperty.call(enums, nodeId) ? enums[nodeId] : undefined;
      const draft = preview?.nodeId === nodeId && "rangeFill" in preview ? preview : null;
      const meter = draft?.rangeFill ?? node.motion?.rangeFill;
      for (const bindingRef of render.bindingTextRefs) {
        const selected =
          meter?.kind === "meter" && meter.enabled && meter.pointId === bindingRef.bindingId;
        const simulate = selected && draft && meter.propertyId === bindingRef.binding.propertyId;
        const text = formatBindingRuntimeText({
          mode,
          binding:
            selected && meter.pointPrefix
              ? {
                  ...bindingRef.binding,
                  format: { ...bindingRef.binding.format, prefix: meter.pointPrefix },
                }
              : bindingRef.binding,
          bindingValues,
          nodeValues: simulate ? { [meter.propertyId]: draft.sample ?? null } : nodeValues,
          nodeEnumLabels: simulate ? undefined : labels,
        });
        const shape = bindingRef.textShape;
        const display = simulate || simulation ? messages.simulated + " · " + text : text;
        shape.text(display);
        const visual = bindingRef.binding.relativeVisual;
        shape.fill(selected && meter.pointColor ? meter.pointColor : visual.fill || "#0f172a");
        shape.fontSize(
          selected && meter.pointSize ? meter.pointSize : Math.max(8, visual.fontSize),
        );
        shape.fontStyle(selected && meter.bold ? "bold" : "normal");
        if (
          !selected ||
          !meter.rollMs ||
          (!live() && !simulate) ||
          !shape.visible() ||
          motionMode(nodeId) !== "full"
        )
          continue;
        const { propertyId, format } = bindingRef.binding;
        const value = simulate ? draft.sample : nodeValues?.[propertyId];
        if (
          typeof value !== "number" ||
          !Number.isFinite(value) ||
          (!simulate && labels?.[propertyId])
        )
          continue;
        rolls.follow(
          nodeId,
          JSON.stringify([meter.pointId, propertyId]),
          value,
          meter.rollMs,
          transitionRate(nodeId),
          (n, active) =>
            shape.text(
              active
                ? display + "  (" + n.toFixed(format.precision) + (n < value ? " ↑)" : " ↓)")
                : display,
            ),
          simulate ? (value === meter.min ? meter.max : meter.min) : value,
        );
      }
    }
    rolls.finish();
    syncClock();
    params.worldLayer.batchDraw();
  }

  function setBindingValues(
    nextBindingValues: BindingValues,
    nextNodeBindingValues?: NodeBindingValues,
    nextNodeEnumLabels?: NodeBindingEnumLabels,
    nextPipeBindingValues?: PipeBindingValues,
    nextIssues: FeedbackIssues = {},
  ): void {
    if (live() && !simulation) quality.receive();
    bindingValues = nextBindingValues;
    nodeBindingValues = nextNodeBindingValues;
    nodeEnumLabels = nextNodeEnumLabels;
    pipeBindingValues = nextPipeBindingValues;
    feedbackIssues = nextIssues;
    if (simulation) return;
    if (live()) rotation.updateReadings({ values: nodeBindingValues, issues: feedbackIssues });
    syncStylesAndPipeFlow();
    refreshBindingTexts();
  }

  function destroy(): void {
    diagnosticSources = {};
    destroyed = true;
    processTrace.stop();
    unsubscribeEffects();
    quality.destroy();
    events.destroy();
    travel.clear();
    media?.removeEventListener?.("change", onMotionPreferenceChange);
    illustrations.clear();
    clock.setRunning(false);
    styles.reset();
    rolls.clear();
    sequences.clear();
    custom.clear();
    mechanical.clear();
    fills.clear();
    traces.clear();
    emphasis.clear();
    transforms.clear();
    rotation.clear();
    movingFlowOverlays.clear();
  }

  return {
    getMotionMetrics: quality.read,
    observeMotionMetrics: quality.observe,
    setMotionSources(next) {
      if (destroyed) return;
      diagnosticSources = next;
      updateTravel();
    },
    inspectMotion(id) {
      const node = params.nodeIdToNode.get(id);
      if (!node || destroyed) return;
      const draft = preview?.nodeId === id ? preview : undefined;
      const styleDraft = draft && "styles" in draft ? draft : undefined;
      const projected = draft
        ? {
            ...node,
            motion: {
              rotation:
                draft.rotation ?? (draft.scope === "rule" ? undefined : node.motion?.rotation),
              styles: styleDraft ? [...styleDraft.styles] : undefined,
            },
          }
        : node;
      const overlay = params.nodeIdToRender.get(id)?.flowOverlay;
      return inspectMotion(
        projected,
        rotation.inspect(node),
        styles.inspect(id),
        live() ? values()?.[id] : styleDraft?.styleValues,
        live() ? issues() : {},
        simulation || preview || !live()
          ? { ...diagnosticSources, readings: undefined }
          : diagnosticSources,
        simulation || draft
          ? "simulation"
          : live()
            ? "live"
            : mode === EditorMode.PREVIEW || preview?.scope === "canvas"
              ? "illustration"
              : "design",
        !!preview?.paused || !rate(id),
        motionMode(id),
        [
          ...events.activeRules(id),
          ...transforms.activeRules(node),
          ...(overlay && movingFlowOverlays.has(overlay) ? ["flow"] : []),
          ...(mechanical.playing(id) ? ["mechanical"] : []),
          ...(travel.playing(id) ? ["travel"] : []),
          ...(traces.playing(id) ? ["trace"] : []),
          ...(emphasis.playing(id) ? ["emphasis"] : []),
          ...(fills.playing(id) ? ["rangeFill"] : []),
        ],
      );
    },
    motionEvents: events.api,
    clearStyles: styles.clear,
    setMotionPreview,
    seekSimulation,
    setMotionSimulation,
    setProcessTrace: (...args) => !destroyed && processTrace.set(...args),
    setMotionViewer,
    setMotionPaused,
    setBindingValues,
    refreshBindingTexts,
    syncMotionState,
    destroy,
  };
}
