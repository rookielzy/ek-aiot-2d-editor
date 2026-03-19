<script setup lang="ts">
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import DeviceBindingForm from "./DeviceBindingForm.vue";
import NodeBlinkRulesPanel from "./NodeBlinkRulesPanel.vue";
import NodeColorRulesPanel from "./NodeColorRulesPanel.vue";
import NodeWeakeningRulesPanel from "./NodeWeakeningRulesPanel.vue";

defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();
</script>

<template>
  <div class="pt-4" :class="ui.sectionTitle">业务属性</div>
  <DeviceBindingForm :node="node" :editable="editable" />
  <NodeColorRulesPanel :node="node" :render-type="renderType" :editable="editable" />
  <NodeWeakeningRulesPanel :node="node" :editable="editable" />
  <NodeBlinkRulesPanel :node="node" :editable="editable" />
  <DataBindingsPanel :node="node" :editable="editable" />
</template>
