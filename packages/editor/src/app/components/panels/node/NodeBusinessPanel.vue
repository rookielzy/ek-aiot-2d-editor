<script setup lang="ts">
import type { NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import DeviceBindingForm from "./DeviceBindingForm.vue";

defineProps<{
  node: NodeInstance;
}>();
</script>

<template>
  <div class="pt-4 text-xs font-semibold text-slate-700">业务属性</div>
  <DeviceBindingForm :node="node" />
  <DataBindingsPanel :node="node" />
</template>
