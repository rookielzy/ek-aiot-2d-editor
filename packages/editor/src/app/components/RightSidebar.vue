<script setup lang="ts">
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";

defineProps<{
  editable: boolean;
}>();
</script>

<template>
  <aside
    class="w-72 shrink-0 overflow-auto border-l border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-3 text-[var(--ek-text-primary)]"
  >
    <CanvasSettingsPanel :editable="editable" />
    <NodePropertiesPanel :editable="editable" />
  </aside>
</template>
