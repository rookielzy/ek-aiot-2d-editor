<script setup lang="ts">
import { computed, ref } from "vue";

import CanvasHost from "../canvas/CanvasHost.vue";
import type { StageHandle } from "../canvas/createStage";
import { createEditorStore } from "../stores/editor.store";
import { provideEditorStore } from "../stores/editorStoreContext";
import {
  EditorLayout,
  EditorMode,
  type EditorLayout as EditorLayoutValue,
  type EditorMode as EditorModeValue,
} from "../types/interaction";
import type { BindingValues } from "../types/runtime";

import EditorToolbar from "./components/EditorToolbar.vue";
import MaterialPanel from "./components/MaterialPanel.vue";
import RightSidebar from "./components/RightSidebar.vue";
import { useGlobalHotkeys } from "./composables/useGlobalHotkeys";

const props = withDefaults(
  defineProps<{
    mode?: EditorModeValue;
    layout?: EditorLayoutValue | null;
    hotkeys?: boolean;
    bindingValues?: BindingValues;
    storeId?: string | null;
  }>(),
  {
    mode: EditorMode.EDIT,
    layout: null,
    hotkeys: true,
    bindingValues: () => ({}),
    storeId: null,
  },
);

const stageHandle = ref<StageHandle | null>(null);
const store = createEditorStore(props.storeId)();

provideEditorStore(store);

const resolvedLayout = computed<EditorLayoutValue>(() => {
  if (props.layout) return props.layout;
  return props.mode === EditorMode.DISPLAY ? EditorLayout.CANVAS_ONLY : EditorLayout.FULL;
});
const editable = computed(() => props.mode === EditorMode.EDIT);

function onCanvasReady(handle: StageHandle): void {
  stageHandle.value = handle;
}

async function getPngBlob(pixelRatio: number): Promise<Blob> {
  const handle = stageHandle.value;
  if (!handle) throw new Error("画布未就绪");
  return await handle.exportPng({ pixelRatio });
}

function zoomBy(multiplier: number): void {
  stageHandle.value?.zoomBy(multiplier);
}

function resetView(): void {
  stageHandle.value?.resetView();
}

function fitToWorld(): void {
  stageHandle.value?.fitToWorld();
}

useGlobalHotkeys({
  store,
  enabled: () => editable.value && props.hotkeys,
});
</script>

<template>
  <div class="flex h-full w-full flex-col">
    <EditorToolbar
      :mode="props.mode"
      :get-png-blob="getPngBlob"
      :zoom-by="zoomBy"
      :reset-view="resetView"
      :fit-to-world="fitToWorld"
    />

    <div class="flex min-h-0 flex-1 overflow-hidden bg-slate-50">
      <MaterialPanel v-if="resolvedLayout === EditorLayout.FULL" :editable="editable" />

      <main class="min-w-0 flex-1">
        <CanvasHost
          class="h-full w-full"
          :mode="props.mode"
          :binding-values="props.bindingValues"
          @ready="onCanvasReady"
        />
      </main>

      <RightSidebar v-if="resolvedLayout === EditorLayout.FULL" :editable="editable" />
    </div>
  </div>
</template>
