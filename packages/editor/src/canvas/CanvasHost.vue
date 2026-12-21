<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from "vue";

import { useEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { getMaterialDragPayload } from "../materials/dnd";
import { useEditorScopedOwner, useEditorScopedStore } from "../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";
import { EditorMode, type EditorMode as EditorModeValue } from "../types/interaction";
import type {
  BindingValues,
  NodeBindingEnumLabels,
  NodeBindingValues,
  PipeBindingValues,
} from "../types/runtime";
import type { MaterialItem } from "../types/schema";
import { buildDataBindingPositionPatch } from "@ek-aiot/2d-editor-core";
import type {
  FeedbackIssues,
  SelectedBindingTarget,
  EditBindingOverlaysPayload,
  CreateStageOptions,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ResolveUnderlaySrc,
  UnderlayRenderer,
} from "@ek-aiot/2d-editor-core";
import { createStage, type StageHandle } from "./createStage";
import { classifyStageVisualPatches, syncStage, type StageSyncAppliedState } from "./stageSync";

const props = defineProps<{
  mode: EditorModeValue;
  motionPaused?: boolean;
  hostAlarms?: import("@ek-aiot/2d-editor-core").HostAlarms;
  motionViewer?: import("@ek-aiot/2d-editor-core").MotionViewer;
  bindingValues: BindingValues;
  nodeBindingValues?: NodeBindingValues;
  nodeEnumLabels?: NodeBindingEnumLabels;
  feedbackIssues?: FeedbackIssues;
  pipeBindingValues?: PipeBindingValues;
  selectedBinding?: SelectedBindingTarget;
  editBindingOverlays?: EditBindingOverlaysPayload | null;
  connectionPortEditTarget?: ConnectionPortEditTarget | null;
  underlayRenderer?: UnderlayRenderer | null;
  resolveUnderlaySrc?: ResolveUnderlaySrc | null;
}>();

const emit = defineEmits<{
  (e: "binding-selection-change", target: SelectedBindingTarget): void;
  (
    e: "binding-position-commit",
    payload: Parameters<NonNullable<CreateStageOptions["onBindingPositionCommit"]>>[0],
  ): void;
  (e: "ready", handle: StageHandle): void;
  (e: "connection-port-edit-intent", intent: ConnectionPortEditIntent): void;
}>();

const store = useEditorScopedStore();
const owner = useEditorScopedOwner();
const runtime = getEditorStoreRuntime(store);
const uiRuntime = useEditorUiRuntime();
const {
  document,
  documentRevision,
  projectionRevision,
  selectedNodeIds,
  snapping,
  activeTool,
  materials,
} = storeToRefs(store);

const editable = computed(() => props.mode === EditorMode.EDIT);
const stageUiTheme = computed(() => uiRuntime.themeTokens.canvas);
const defaultMessages = computed(() => uiRuntime.messages.defaults);
const sidebarMessages = computed(() => uiRuntime.messages.sidebar);
const stageUiMessages = computed(() => ({
  rotationFeedback: sidebarMessages.value.rotationFeedback,
  rotationIllustration: sidebarMessages.value.rotationIllustration,
  textSingleFallback: defaultMessages.value.textSingleFallback,
  textMultiFallback: defaultMessages.value.textMultiFallback,
  materialWarning: {
    title: sidebarMessages.value.missingMaterialTitle,
    typePrefix: sidebarMessages.value.missingMaterialTypePrefix,
  },
  exportPng: {
    blobFailed: uiRuntime.messages.feedback.exportPngBlobFailed,
    invalidCanvasSize: uiRuntime.messages.feedback.exportPngInvalidCanvasSize,
    canvasTooLarge: uiRuntime.messages.feedback.exportPngCanvasTooLarge,
    corsRequired: uiRuntime.messages.feedback.exportPngCorsRequired,
    underlayRenderFailed: uiRuntime.messages.feedback.exportPngUnderlayRenderFailed,
    unknownDetail: uiRuntime.messages.feedback.exportPngUnknownDetail,
  },
  underlay: {
    loading: uiRuntime.messages.canvasSettings.underlayStageLoading,
    rendererUnavailable: uiRuntime.messages.canvasSettings.underlayStageRendererUnavailable,
    passwordRequired: uiRuntime.messages.canvasSettings.underlayStagePasswordRequired,
    corrupted: uiRuntime.messages.canvasSettings.underlayStageCorrupted,
    notPdf: uiRuntime.messages.canvasSettings.underlayStageNotPdf,
    loadFailed: uiRuntime.messages.canvasSettings.underlayStageLoadFailed,
  },
}));

const containerRef = ref<HTMLDivElement | null>(null);
let stageHandle: StageHandle | null = null;
let applied: StageSyncAppliedState | null = null;
let stageMaterials: readonly MaterialItem[] = [];
let unregisterStage: (() => void) | null = null;
let resizeObserver: ResizeObserver | null = null;
let resizeRaf = 0;
let stageActive = false;

function syncLatestCanonical(force: { canvas?: boolean; nodes?: boolean } = {}): void {
  applied = syncStage({
    stage: stageHandle,
    selectedBinding: props.selectedBinding,
    editBindingOverlays: toRaw(props.editBindingOverlays),
    snapshot: {
      document: document.value,
      documentRevision: documentRevision.value,
      projectionRevision: projectionRevision.value,
      stageProjection: runtime?.getStageProjection(),
      mode: props.mode,
      activeTool: activeTool.value,
      selectedNodeIds: selectedNodeIds.value,
      snapping: snapping.value,
      bindingValues: props.bindingValues,
      nodeBindingValues: props.nodeBindingValues,
      nodeEnumLabels: props.nodeEnumLabels,
      feedbackIssues: props.feedbackIssues,
      pipeBindingValues: props.pipeBindingValues,
      materials: materials.value,
    },
    uiTheme: stageUiTheme.value,
    uiMessages: stageUiMessages.value,
    previousApplied: applied,
    forceCanvas: force.canvas,
    forceNodes: force.nodes,
    onMaterialSnapshot: (nextMaterials) => {
      stageMaterials = nextMaterials;
    },
  });
}

function recoverCanonical(): void {
  syncLatestCanonical({ canvas: true, nodes: true });
}

function scheduleResize(): void {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    const container = containerRef.value;
    if (!stageActive || !container || !stageHandle) return;
    stageHandle.setSize({
      width: Math.max(1, Math.round(container.clientWidth)),
      height: Math.max(1, Math.round(container.clientHeight)),
    });
  });
}

function enableResizeObserver(): void {
  const container = containerRef.value;
  if (!container || resizeObserver) return;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(container);
  }
  scheduleResize();
}

function disableResizeObserver(): void {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = 0;
}

function onCanvasDragOver(event: DragEvent): void {
  if (!editable.value) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
}

function onCanvasDrop(event: DragEvent): void {
  if (!editable.value || !stageHandle) return;
  event.preventDefault();
  const payload = event.dataTransfer && getMaterialDragPayload(event.dataTransfer);
  const worldPoint = stageHandle.clientToWorldPoint({ x: event.clientX, y: event.clientY });
  if (!payload || !worldPoint) return;
  const result = store.addNodeFromMaterial({
    materialType: payload.materialType,
    dropWorld: worldPoint,
    textMultiFallback: defaultMessages.value.textMultiFallback,
  });
  if (result.status !== "changed") recoverCanonical();
}

function teardownStage(): void {
  stageActive = false;
  disableResizeObserver();
  runtime?.cancelOwnerControlDrafts(owner);
  stageHandle?.cancelActivePreview();
  unregisterStage?.();
  unregisterStage = null;
  stageHandle?.destroy();
  stageHandle = null;
  applied = null;
  stageMaterials = [];
}

function mountStage(): void {
  const container = containerRef.value;
  if (!container) return;
  stageActive = true;
  const resolveUnderlaySrc: ResolveUnderlaySrc | undefined = props.resolveUnderlaySrc
    ? (src) => {
        const resolver = props.resolveUnderlaySrc;
        return resolver ? resolver(src) : Promise.resolve(src);
      }
    : undefined;
  let selectingFromStage = false;
  stageHandle = createStage(container, {
    mode: props.mode,
    uiTheme: stageUiTheme.value,
    uiMessages: stageUiMessages.value,
    underlayRenderer: props.underlayRenderer ? toRaw(props.underlayRenderer) : undefined,
    resolveUnderlaySrc,
    resolveMaterialByType: (type) =>
      stageMaterials.find((material) => material.type === type) ?? null,
    onSelectionChange: (ids) => {
      if (!stageActive || !editable.value) return;
      selectingFromStage = true;
      try {
        store.setSelectedNodeIds(ids);
      } finally {
        selectingFromStage = false;
      }
    },
    onBindingSelectionChange(target) {
      if (stageActive && (editable.value || !target)) emit("binding-selection-change", target);
    },
    onBindingPositionCommit(payload) {
      if (!stageActive || !editable.value) return;
      const patch = buildDataBindingPositionPatch(document.value.nodes, payload);
      if (!patch) return recoverCanonical();
      const result = store.patchNodeDataBinding(patch);
      if (result.status !== "changed") return recoverCanonical();
      emit("binding-position-commit", payload);
    },
    onNodesVisualPatch: (patches) => {
      if (!stageActive || !editable.value) return;
      const intent = classifyStageVisualPatches(patches);
      if (!intent) return recoverCanonical();
      const result =
        intent.kind === "move"
          ? store.moveNodes(intent.patches)
          : store.transformNodes(intent.patches);
      if (result.status !== "changed") recoverCanonical();
    },
    onNodeTextPatch: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.patchNodeText(payload);
      if (result.status !== "changed") recoverCanonical();
    },
    onPipeDrawCommit: ({ pointsWorld }) => {
      if (!stageActive || !editable.value) return;
      const result = store.addPipeFromWorldPoints({
        points: pointsWorld,
        name: defaultMessages.value.pipeName,
      });
      if (result.status !== "changed") recoverCanonical();
    },
    onPipeEditCommit: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.patchPipeFromWorldPoints(payload);
      if (result.status !== "changed") recoverCanonical();
    },
    onTopologyConnectionCreateCommit: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.createTopologyConnection(payload);
      if (result.status !== "changed") recoverCanonical();
    },
    onTopologyReconnectCommit: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.reconnectTopologyConnection(payload);
      if (result.status !== "changed") recoverCanonical();
    },
    onConnectionRouteWaypointsCommit: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.rerouteConnection({
        connectionId: payload.connectionId,
        routeMode: payload.routeMode,
        waypoints: payload.waypoints,
      });
      if (result.status !== "changed") recoverCanonical();
    },
    onConnectionRerouteRequest: (payload) => {
      if (!stageActive || !editable.value) return;
      const result = store.rerouteConnection(payload);
      if (result.status !== "changed") recoverCanonical();
    },
    onConnectionPortEditIntent: (intent) => {
      if (!stageActive || !editable.value) return;
      if (intent.kind !== "update-geometry") {
        emit("connection-port-edit-intent", intent);
        return;
      }
      try {
        store.patchInstanceConnectionPort({
          nodeId: intent.nodeId,
          portId: intent.portId,
          patch: intent.patch,
        });
      } catch {
        // The final canonical sync below also handles command exceptions.
      }
      try {
        emit("connection-port-edit-intent", intent);
      } finally {
        syncLatestCanonical({ nodes: true });
      }
    },
    onToolRequest: (tool) => {
      if (!stageActive || !editable.value) return;
      store.setActiveTool(tool);
    },
  });
  unregisterStage =
    runtime?.registerStage(owner, () => {
      if (!selectingFromStage) stageHandle?.cancelActivePreview();
    }) ?? null;
  emit("ready", stageHandle);
  syncLatestCanonical();
  syncMotionPaused();
  stageHandle.setConnectionPortEditTarget(props.connectionPortEditTarget ?? null);
  enableResizeObserver();
}

onMounted(() => {
  mountStage();
});

watch([() => props.underlayRenderer, () => Boolean(props.resolveUnderlaySrc)], () => {
  if (!containerRef.value) return;
  teardownStage();
  mountStage();
});

watch(
  [
    documentRevision,
    projectionRevision,
    document,
    selectedNodeIds,
    snapping,
    activeTool,
    materials,
    () => props.selectedBinding,
    () => props.editBindingOverlays,
    () => props.bindingValues,
    () => props.nodeBindingValues,
    () => props.nodeEnumLabels,
    () => props.feedbackIssues,
    () => props.pipeBindingValues,
    () => props.mode,
    stageUiTheme,
    stageUiMessages,
  ],
  () => syncLatestCanonical(),
);

watch(
  () => props.mode,
  (mode, previousMode) => {
    if (mode !== previousMode && mode !== EditorMode.EDIT) {
      runtime?.cancelOwnerControlDrafts(owner);
      runtime?.cancelOwnerStagePreviews(owner);
    }
  },
);

function syncMotionPaused(): void {
  if (props.mode !== EditorMode.EDIT)
    stageHandle?.setMotionViewer(props.motionViewer ?? {}, props.hostAlarms ?? {});
  if (props.mode === EditorMode.DISPLAY) stageHandle?.setMotionPaused(props.motionPaused === true);
}

watch(
  [() => props.mode, () => props.motionPaused, () => props.motionViewer, () => props.hostAlarms],
  syncMotionPaused,
);

watch(
  () => props.connectionPortEditTarget,
  (target) => stageHandle?.setConnectionPortEditTarget(target ?? null),
);

onBeforeUnmount(() => {
  teardownStage();
});
</script>

<template>
  <div
    ref="containerRef"
    class="h-full w-full overflow-hidden"
    @dragover="onCanvasDragOver"
    @drop="onCanvasDrop"
  />
</template>
