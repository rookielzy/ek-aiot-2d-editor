<script setup lang="ts">
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";

defineProps<{
  editable: boolean;
}>();
</script>

<template>
  <aside class="w-72 shrink-0 overflow-auto border-l bg-white p-3">
    <CanvasSettingsPanel :editable="editable" />
    <NodePropertiesPanel :editable="editable" />
  </aside>
</template>
