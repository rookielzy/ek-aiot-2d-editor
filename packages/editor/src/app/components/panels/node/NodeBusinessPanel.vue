<script setup lang="ts">
import { computed } from "vue";
import { getNodeDeviceBinding } from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import ConnectionPortsPanel from "./ConnectionPortsPanel.vue";
import DeviceBindingForm from "./DeviceBindingForm.vue";
import NodeBlinkRulesPanel from "./NodeBlinkRulesPanel.vue";
import NodeColorRulesPanel from "./NodeColorRulesPanel.vue";
import NodeWeakeningRulesPanel from "./NodeWeakeningRulesPanel.vue";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeBusinessMessages = computed(() => uiRuntime.messages.nodeBusiness);
const nodeDataSourceBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});
</script>

<template>
  <div class="pt-4" :class="ui.sectionTitle">{{ nodeBusinessMessages.title }}</div>
  <ConnectionPortsPanel :node="node" :editable="editable" />
  <DeviceBindingForm :node="node" :editable="editable" />
  <NodeColorRulesPanel :node="node" :render-type="renderType" :editable="editable" />
  <NodeWeakeningRulesPanel :node="node" :editable="editable" />
  <NodeBlinkRulesPanel :node="node" :editable="editable" />
  <DataBindingsPanel
    :key="`${node.id}:${nodeDataSourceBinding?.connectionId ?? ''}:${nodeDataSourceBinding?.deviceId ?? node.businessData.deviceInfo.deviceId}:${uiRuntime.bindingCatalogEpoch ?? 0}`"
    :node="node"
    :editable="editable"
  />
</template>
