<script setup lang="ts">
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";

withDefaults(
  defineProps<{
    editable: boolean;
    embedded?: boolean;
  }>(),
  { embedded: false },
);
</script>

<template>
  <aside
    :class="[
      'overflow-auto bg-[var(--ek-panel-bg)] p-3 text-[var(--ek-text-primary)]',
      embedded ? 'min-h-0 w-full flex-1' : 'w-72 shrink-0 border-l border-[var(--ek-panel-border)]',
    ]"
  >
    <CanvasSettingsPanel :editable="editable" />
    <NodePropertiesPanel :editable="editable" />
  </aside>
</template>
