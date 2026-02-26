<script setup lang="ts">
import { storeToRefs } from "pinia";
import { onBeforeUnmount, onMounted, ref, watch, type WatchStopHandle } from "vue";

import { useEditorStore } from "../stores/editor.store";
import { CanvasSizeMode, type CanvasConfig } from "../types/schema";
import { createStage, type StageHandle } from "./createStage";

const store = useEditorStore();
const { canvas } = storeToRefs(store);

const containerRef = ref<HTMLDivElement | null>(null);
let stageHandle: StageHandle | null = null;
let stopWatch: WatchStopHandle | null = null;

let resizeObserver: ResizeObserver | null = null;
let resizeRaf = 0;

function scheduleFitResize(): void {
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

function enableFitObserver(): void {
  if (resizeObserver) return;
  const container = containerRef.value;
  if (!container) return;

  resizeObserver = new ResizeObserver(() => scheduleFitResize());
  resizeObserver.observe(container);
  scheduleFitResize();
}

function disableFitObserver(): void {
  resizeObserver?.disconnect();
  resizeObserver = null;

  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = 0;
}

function applySizeMode(next: CanvasConfig): void {
  if (!stageHandle) return;

  if (next.sizeMode === CanvasSizeMode.FIT) {
    enableFitObserver();
    return;
  }

  disableFitObserver();
  stageHandle.setSize({
    width: next.fixedSize.width,
    height: next.fixedSize.height,
  });
}

onMounted(() => {
  const container = containerRef.value;
  if (!container) return;
  stageHandle = createStage(container);

  stageHandle.setCanvasConfig(canvas.value);
  applySizeMode(canvas.value);

  stopWatch = watch(
    canvas,
    (next) => {
      if (!stageHandle) return;
      stageHandle.setCanvasConfig(next);
      applySizeMode(next);
    },
    { deep: true },
  );
});

onBeforeUnmount(() => {
  stopWatch?.();
  stopWatch = null;
  disableFitObserver();
  stageHandle?.destroy();
  stageHandle = null;
});
</script>

<template>
  <div ref="containerRef" class="h-full w-full overflow-auto bg-white" />
</template>
