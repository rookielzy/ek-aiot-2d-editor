<script setup lang="ts">
import { computed, ref, nextTick } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import PropertyCatalogPicker from "./PropertyCatalogPicker.vue";
import type { CatalogProperty } from "@ek-aiot/2d-editor-core";
import DataBindingCard from "./DataBindingCard.vue";
import { Button } from "../../../../components/ui/button";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();

const enabled = computed(() => props.editable && props.node.businessData.deviceInfo.isBound);
const dataBindingsMessages = computed(() => uiRuntime.messages.dataBindings);
const adding = ref(false);
const heading = ref<HTMLDivElement>();
function closeAdding() {
  adding.value = false;
  void nextTick(() => heading.value?.querySelector("button")?.focus());
}
function onAdd(): void {
  if (enabled.value) adding.value = true;
}
function select(item: CatalogProperty): void {
  if (
    !enabled.value ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== props.node.id
  )
    return;
  const device = store.nodes.find((node) => node.id === props.node.id)?.businessData.deviceInfo;
  if (!device?.isBound || device.deviceId !== props.node.businessData.deviceInfo.deviceId) return;
  store.addNodeDataBinding({
    nodeId: props.node.id,
    propertyName: item.name?.trim() || uiRuntime.messages.defaults.newBindingName,
    propertyId: item.propertyId,
    unit: item.unit,
  });
  closeAdding();
}
function onRemove(bindingId: string): void {
  if (!enabled.value) return;
  store.removeNodeDataBinding({ nodeId: props.node.id, bindingId });
}
</script>

<template>
  <section class="ek-property-group" :aria-label="dataBindingsMessages.title">
    <div ref="heading" class="ek-binding-heading">
      <div :class="ui.fieldLabel">{{ dataBindingsMessages.title }}</div>
      <Button type="button" size="sm" :disabled="!enabled" @click="onAdd">
        {{ dataBindingsMessages.add }}
      </Button>
    </div>

    <div v-if="!props.node.businessData.deviceInfo.isBound" class="mt-1" :class="ui.helperText">
      {{ dataBindingsMessages.bindDeviceFirst }}
    </div>
    <div v-else-if="!props.editable" class="mt-1" :class="ui.helperText">
      {{ dataBindingsMessages.readonly }}
    </div>

    <PropertyCatalogPicker
      v-if="adding && enabled"
      :device-id="node.businessData.deviceInfo.deviceId ?? ''"
      property-id=""
      name=""
      :editable="enabled"
      adding
      @select="select"
      @cancel="closeAdding"
    />
    <div class="mt-2 space-y-2">
      <div v-if="node.businessData.dataBindings.length === 0" :class="ui.helperText">
        {{ dataBindingsMessages.empty }}
      </div>

      <DataBindingCard
        v-for="binding in node.businessData.dataBindings"
        :key="binding.id"
        :binding="binding"
        :node-id="node.id"
        :device-id="node.businessData.deviceInfo.deviceId ?? ''"
        :enabled="enabled"
        :on-remove="onRemove"
      />
    </div>
  </section>
</template>
