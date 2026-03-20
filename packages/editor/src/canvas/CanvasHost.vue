<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onBeforeUnmount, onMounted, ref, watch, type WatchStopHandle } from "vue";

import { useEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { getMaterialDragPayload } from "../materials/dnd";
import { useEditorScopedStore } from "../stores/editorStoreContext";
import { EditorMode, EditorTool, type EditorMode as EditorModeValue } from "../types/interaction";
import type { BindingValues } from "../types/runtime";
import type { CanvasConfig } from "../types/schema";
import { createStage, type StageHandle } from "./createStage";

const props = defineProps<{
  mode: EditorModeValue;
  bindingValues: BindingValues;
}>();

const emit = defineEmits<{
  (e: "ready", handle: StageHandle): void;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const { canvas, nodes, selectedNodeIds, snapping, activeTool, materials } = storeToRefs(store);

const editable = computed(() => props.mode === EditorMode.EDIT);
const stageUiTheme = computed(() => uiRuntime.themeTokens.canvas);
const defaultMessages = computed(() => uiRuntime.messages.defaults);
const sidebarMessages = computed(() => uiRuntime.messages.sidebar);
const stageUiMessages = computed(() => ({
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
    unknownDetail: uiRuntime.messages.feedback.exportPngUnknownDetail,
  },
}));

const containerRef = ref<HTMLDivElement | null>(null);
let stageHandle: StageHandle | null = null;
let stopCanvasWatch: WatchStopHandle | null = null;
let stopNodesWatch: WatchStopHandle | null = null;
let stopSelectionWatch: WatchStopHandle | null = null;
let stopSnappingWatch: WatchStopHandle | null = null;
let stopToolWatch: WatchStopHandle | null = null;
let stopBindingValuesWatch: WatchStopHandle | null = null;
let stopUiThemeWatch: WatchStopHandle | null = null;
let stopUiMessagesWatch: WatchStopHandle | null = null;
let stopMaterialsWatch: WatchStopHandle | null = null;

let resizeObserver: ResizeObserver | null = null;
let resizeRaf = 0;

function resolveStageSelection(ids: string[]): string[] {
  return props.mode === EditorMode.DISPLAY ? [] : ids;
}

function scheduleResize(): void {
  if (resizeRaf) return;

  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    const container = containerRef.value;
    if (!container || !stageHandle) return;
    stageHandle.setSize({
      width: Math.max(container.clientWidth, 1),
      height: Math.max(container.clientHeight, 1),
    });
  });
}

function enableResizeObserver(): void {
  if (resizeObserver) return;
  const container = containerRef.value;
  if (!container) return;

  resizeObserver = new ResizeObserver(() => scheduleResize());
  resizeObserver.observe(container);
  scheduleResize();
}

function disableResizeObserver(): void {
  resizeObserver?.disconnect();
  resizeObserver = null;

  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = 0;
}

function applyCanvasConfig(next: CanvasConfig): void {
  stageHandle?.setCanvasConfig(next);
}

function onCanvasDragOver(event: DragEvent): void {
  if (!editable.value) return;
  event.preventDefault();
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  dataTransfer.dropEffect = "copy";
}

function onCanvasDrop(event: DragEvent): void {
  if (!editable.value) return;
  event.preventDefault();
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer || !stageHandle) return;

  const payload = getMaterialDragPayload(dataTransfer);
  if (!payload) return;

  const worldPoint = stageHandle.clientToWorldPoint({
    x: event.clientX,
    y: event.clientY,
  });
  if (!worldPoint) return;

  const nodeId = store.addNodeFromMaterial({
    materialType: payload.materialType,
    dropWorld: worldPoint,
    textMultiFallback: defaultMessages.value.textMultiFallback,
  });
  if (!nodeId) return;

  store.setSelectedNodeIds([nodeId]);
}

onMounted(() => {
  const container = containerRef.value;
  if (!container) return;
  stageHandle = createStage(container, {
    mode: props.mode,
    uiTheme: stageUiTheme.value,
    uiMessages: stageUiMessages.value,
    resolveMaterialByType: (type) => store.materials.find((m) => m.type === type) ?? null,
    onSelectionChange: (ids) => {
      if (!editable.value) return;
      store.setSelectedNodeIds(ids);
    },
    onNodesVisualPatch: (patches) => {
      if (!editable.value) return;
      store.patchNodesVisual(patches);
    },
    onNodeTextPatch: (payload) => {
      if (!editable.value) return;
      store.patchNodeText(payload);
    },
    onPipeDrawCommit: ({ pointsWorld }) => {
      if (!editable.value) return;
      const id = store.addPipeFromWorldPoints({
        points: pointsWorld,
        name: defaultMessages.value.pipeName,
      });
      if (!id) return;
      store.setSelectedNodeIds([id]);
    },
    onPipeEditCommit: ({ id, pointsWorld }) => {
      if (!editable.value) return;
      store.patchPipeFromWorldPoints({ id, pointsWorld });
    },
    onToolRequest: (nextTool) => {
      if (!editable.value) return;
      store.setActiveTool(nextTool);
    },
  });
  emit("ready", stageHandle);

  stageHandle.setNodes(nodes.value);
  stageHandle.setBindingValues(props.bindingValues);
  applyCanvasConfig(canvas.value);
  stageHandle.setSnappingConfig(snapping.value);
  stageHandle.setTool(props.mode === EditorMode.EDIT ? activeTool.value : EditorTool.SELECT);
  stageHandle.setSelection(resolveStageSelection(selectedNodeIds.value));
  enableResizeObserver();

  stopCanvasWatch = watch(
    canvas,
    (next) => {
      applyCanvasConfig(next);
    },
    { deep: true },
  );

  stopNodesWatch = watch(
    nodes,
    (next) => {
      stageHandle?.setNodes(next);
    },
    { deep: true },
  );

  stopSelectionWatch = watch(
    [selectedNodeIds, () => props.mode],
    ([nextSelectedNodeIds, nextMode]) => {
      stageHandle?.setMode(nextMode);
      stageHandle?.setSelection(nextMode === EditorMode.DISPLAY ? [] : nextSelectedNodeIds);
    },
    { immediate: false },
  );

  stopSnappingWatch = watch(
    snapping,
    (next) => {
      stageHandle?.setSnappingConfig(next);
    },
    { deep: true },
  );

  stopToolWatch = watch(
    [() => props.mode, activeTool],
    ([nextMode, nextTool]) => {
      if (nextMode !== EditorMode.EDIT) {
        stageHandle?.setTool(EditorTool.SELECT);
        return;
      }
      stageHandle?.setTool(nextTool);
    },
    { immediate: false },
  );

  stopBindingValuesWatch = watch(
    () => props.bindingValues,
    (next) => {
      stageHandle?.setBindingValues(next);
    },
    { deep: true },
  );

  stopUiThemeWatch = watch(
    stageUiTheme,
    (next) => {
      stageHandle?.setUiTheme(next);
    },
    { deep: true },
  );

  stopUiMessagesWatch = watch(
    stageUiMessages,
    (next) => {
      stageHandle?.setUiMessages(next);
    },
    { deep: true },
  );

  stopMaterialsWatch = watch(
    materials,
    () => {
      stageHandle?.refreshMaterialDependentNodes();
    },
    { deep: true, immediate: false },
  );
});

onBeforeUnmount(() => {
  stopCanvasWatch?.();
  stopCanvasWatch = null;
  stopNodesWatch?.();
  stopNodesWatch = null;
  stopSelectionWatch?.();
  stopSelectionWatch = null;
  stopSnappingWatch?.();
  stopSnappingWatch = null;
  stopToolWatch?.();
  stopToolWatch = null;
  stopBindingValuesWatch?.();
  stopBindingValuesWatch = null;
  stopUiThemeWatch?.();
  stopUiThemeWatch = null;
  stopUiMessagesWatch?.();
  stopUiMessagesWatch = null;
  stopMaterialsWatch?.();
  stopMaterialsWatch = null;
  disableResizeObserver();
  stageHandle?.destroy();
  stageHandle = null;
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
