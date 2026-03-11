<script setup lang="ts">
import { setMaterialDragPayload } from "../../materials/dnd";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import type { MaterialItem } from "../../types/schema";

defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();

function onMaterialDragStart(material: MaterialItem, event: DragEvent): void {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  setMaterialDragPayload({ dataTransfer, materialType: material.type });
}
</script>

<template>
  <aside class="w-60 shrink-0 border-r bg-white p-3">
    <div class="text-xs font-semibold text-slate-700">物料</div>
    <div class="mt-2 space-y-1">
      <div
        v-for="m in store.materials"
        :key="m.type"
        class="rounded border px-2 py-1 text-xs text-slate-700"
        :class="editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed opacity-60'"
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
