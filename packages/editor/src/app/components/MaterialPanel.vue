<script setup lang="ts">
import { computed } from "vue";

import { setMaterialDragPayload } from "../../materials/dnd";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import type { MaterialItem } from "../../types/schema";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";

defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const panelTitle = computed(() => uiRuntime.messages.materials.title);

function onMaterialDragStart(material: MaterialItem, event: DragEvent): void {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  setMaterialDragPayload({ dataTransfer, materialType: material.type });
}
</script>

<template>
  <aside
    class="min-h-0 w-60 shrink-0 overflow-y-auto border-r border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-3"
  >
    <div :class="ui.sectionTitle">{{ panelTitle }}</div>
    <div class="mt-2 space-y-1">
      <div
        v-for="m in store.materials"
        :key="m.type"
        :class="[
          ui.card,
          'text-xs text-[var(--ek-text-primary)]',
          editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed opacity-60',
        ]"
        :draggable="editable"
        @dragstart="editable ? onMaterialDragStart(m, $event) : undefined"
      >
        <div class="flex items-center gap-2">
          <img
            v-if="m.thumbnail"
            :src="m.thumbnail"
            :alt="m.name"
            class="h-6 w-6 shrink-0 rounded object-contain"
            draggable="false"
          />
          <div class="min-w-0 flex-1 truncate">
            {{ m.name }}
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
