<script setup lang="ts">
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import DeviceBindingForm from "./DeviceBindingForm.vue";
import NodeColorRulesPanel from "./NodeColorRulesPanel.vue";

defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();
</script>

<template>
  <div class="pt-4 text-xs font-semibold text-slate-700">业务属性</div>
  <DeviceBindingForm :node="node" :editable="editable" />
  <NodeColorRulesPanel :node="node" :render-type="renderType" :editable="editable" />
  <DataBindingsPanel :node="node" :editable="editable" />
</template>
