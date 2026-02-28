<script setup lang="ts">
import { storeToRefs } from "pinia";
import { onBeforeUnmount, onMounted, ref, watch, type WatchStopHandle } from "vue";

import { useEditorStore } from "../stores/editor.store";
import type { CanvasConfig } from "../types/schema";
import { createStage, type StageHandle } from "./createStage";

const store = useEditorStore();
const { canvas, nodes, selectedNodeIds } = storeToRefs(store);

const containerRef = ref<HTMLDivElement | null>(null);
let stageHandle: StageHandle | null = null;
let stopCanvasWatch: WatchStopHandle | null = null;
let stopNodesWatch: WatchStopHandle | null = null;
let stopSelectionWatch: WatchStopHandle | null = null;

let resizeObserver: ResizeObserver | null = null;
let resizeRaf = 0;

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

onMounted(() => {
  const container = containerRef.value;
  if (!container) return;
  stageHandle = createStage(container, {
    onSelectionChange: (ids) => store.setSelectedNodeIds(ids),
    onNodesVisualPatch: (patches) => store.patchNodesVisual(patches),
  });

  stageHandle.setNodes(nodes.value);
  stageHandle.setSelection(selectedNodeIds.value);
  applyCanvasConfig(canvas.value);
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

  stopSelectionWatch = watch(selectedNodeIds, (next) => {
    stageHandle?.setSelection(next);
  });
});

onBeforeUnmount(() => {
  stopCanvasWatch?.();
  stopCanvasWatch = null;
  stopNodesWatch?.();
  stopNodesWatch = null;
  stopSelectionWatch?.();
  stopSelectionWatch = null;
  disableResizeObserver();
  stageHandle?.destroy();
  stageHandle = null;
});
</script>

<template>
  <div ref="containerRef" class="h-full w-full overflow-hidden bg-white" />
</template>
