<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import ConnectionPortsPanel from "./ConnectionPortsPanel.vue";
import DeviceBindingForm from "./DeviceBindingForm.vue";
import NodeBlinkRulesPanel from "./NodeBlinkRulesPanel.vue";
import NodeColorRulesPanel from "./NodeColorRulesPanel.vue";
import NodeWeakeningRulesPanel from "./NodeWeakeningRulesPanel.vue";

defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const uiRuntime = useEditorUiRuntime();
const nodeBusinessMessages = computed(() => uiRuntime.messages.nodeBusiness);
</script>

<template>
  <div class="pt-4" :class="ui.sectionTitle">{{ nodeBusinessMessages.title }}</div>
  <ConnectionPortsPanel :node="node" :editable="editable" />
  <DeviceBindingForm :node="node" :editable="editable" />
  <NodeColorRulesPanel :node="node" :render-type="renderType" :editable="editable" />
  <NodeWeakeningRulesPanel :node="node" :editable="editable" />
  <NodeBlinkRulesPanel :node="node" :editable="editable" />
  <DataBindingsPanel
    :key="`${node.id}:${node.businessData.deviceInfo.deviceId}:${uiRuntime.bindingCatalogEpoch ?? 0}`"
    :node="node"
    :editable="editable"
  />
</template>
