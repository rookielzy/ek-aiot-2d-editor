<script setup lang="ts">
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";
</script>

<template>
  <aside class="w-72 shrink-0 overflow-auto border-l bg-white p-3">
    <CanvasSettingsPanel />
    <NodePropertiesPanel />
  </aside>
</template>
