<script setup lang="ts">
import { computed } from "vue";
import {
  type MeasurementField,
  type SelectedBindingTarget,
  getNodeDeviceBinding,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";

import DataBindingsPanel from "./DataBindingsPanel.vue";
import DeviceBindingSection from "./DeviceBindingSection.vue";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
  selectedBinding: SelectedBindingTarget;
}>();

const defaults = new Map<string, MeasurementField>();
const store = useEditorScopedStore();
const nodeDataSourceBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});
</script>

<template>
  <DeviceBindingSection
    v-if="selectedBinding?.nodeId !== node.id"
    :node="node"
    :editable="editable"
  />
  <DataBindingsPanel
    :key="`${node.id}:${nodeDataSourceBinding?.connectionId ?? ''}:${nodeDataSourceBinding?.deviceId ?? ''}`"
    :selected-binding="selectedBinding"
    :defaults="defaults"
    :node="node"
    :editable="editable"
  />
</template>
