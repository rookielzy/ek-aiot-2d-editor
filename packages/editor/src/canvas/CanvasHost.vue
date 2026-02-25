<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

import { createStage, type StageHandle } from "./createStage";

const containerRef = ref<HTMLDivElement | null>(null);
let stageHandle: StageHandle | null = null;

onMounted(() => {
  const container = containerRef.value;
  if (!container) return;
  stageHandle = createStage(container);
});

onBeforeUnmount(() => {
  stageHandle?.destroy();
  stageHandle = null;
});
</script>

<template>
  <div ref="containerRef" class="h-full w-full" />
</template>
