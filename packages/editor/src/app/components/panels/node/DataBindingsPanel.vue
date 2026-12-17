<script setup lang="ts">
import { computed } from "vue";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { discoverDeviceRealtimeProperties, getNodeDeviceBinding } from "@ek-aiot/2d-editor-core";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import DataBindingCard from "./DataBindingCard.vue";
import { Button } from "../../../../components/ui/button";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();

const nodeDataSourceBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});
const deviceBound = computed(() => Boolean(nodeDataSourceBinding.value));
const deviceId = computed(() => nodeDataSourceBinding.value?.deviceId ?? "");
const enabled = computed(() => props.editable && deviceBound.value);
const dataBindingsMessages = computed(() => uiRuntime.messages.dataBindings);

const realtime = useDeviceEndpoint(
  {
    service: computed(() => uiRuntime.dataSources?.service),
    revision: computed(() => uiRuntime.dataSources?.revision ?? "0:0"),
  },
  () => {
    const id = nodeDataSourceBinding.value?.connectionId;
    if (!id || !enabled.value || !props.node.businessData.dataBindings.length) return undefined;
    return store.dataSources.connections[id];
  },
  "deviceRealtime",
);
const fields = computed(() => {
  const result = realtime.value;
  const device = result?.ok && result.records.find((item) => item.deviceId === deviceId.value);
  return device ? discoverDeviceRealtimeProperties(device) : [];
});
function onAdd(): void {
  if (!enabled.value) return;
  store.addNodeDataBinding({
    nodeId: props.node.id,
    propertyName: uiRuntime.messages.defaults.newBindingName,
  });
}

function onRemove(bindingId: string): void {
  if (!enabled.value) return;
  store.removeNodeDataBinding({ nodeId: props.node.id, bindingId });
}
</script>

<template>
  <section class="ek-property-group" :aria-label="dataBindingsMessages.title">
    <div class="ek-binding-heading">
      <div :class="ui.fieldLabel">{{ dataBindingsMessages.title }}</div>
      <Button type="button" size="sm" :disabled="!enabled" @click="onAdd">
        {{ dataBindingsMessages.add }}
      </Button>
    </div>

    <div v-if="!deviceBound" class="mt-1" :class="ui.helperText">
      {{ dataBindingsMessages.bindDeviceFirst }}
    </div>
    <div v-else-if="!props.editable" class="mt-1" :class="ui.helperText">
      {{ dataBindingsMessages.readonly }}
    </div>

    <div class="mt-2 space-y-2">
      <div v-if="node.businessData.dataBindings.length === 0" :class="ui.helperText">
        {{ dataBindingsMessages.empty }}
      </div>

      <DataBindingCard
        v-for="binding in node.businessData.dataBindings"
        :key="binding.id"
        :binding="binding"
        :node-id="node.id"
        :fields="fields"
        :enabled="enabled"
        :on-remove="onRemove"
      />
    </div>
  </section>
</template>
