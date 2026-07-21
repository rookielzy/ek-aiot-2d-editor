<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { DataBindingItem, NodeInstance } from "../../../../types/schema";
import DataBindingCard from "./DataBindingCard.vue";
import { useDataBindingDrafts } from "../../../composables/useDataBindingDrafts";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();

const nodeRef = computed(() => props.node);
const enabled = computed(
  () => props.editable && Boolean(props.node.businessData.deviceInfo.isBound),
);
const dataBindingsMessages = computed(() => uiRuntime.messages.dataBindings);
const defaultMessages = computed(() => uiRuntime.messages.defaults);

const {
  draftById,
  onFocus,
  onInput,
  onAlignChange,
  onVisibleChange,
  onBlur,
  onKeydown,
  onAdd,
  onRemove,
} = useDataBindingDrafts({
  node: nodeRef,
  enabled,
  addBinding: () => {
    const result = store.addNodeDataBinding({
      nodeId: props.node.id,
      propertyName: defaultMessages.value.newBindingName,
    });
    return result.status === "changed" ? (result.output?.bindingId ?? null) : null;
  },
  removeBinding: (bindingId) => store.removeNodeDataBinding({ nodeId: props.node.id, bindingId }),
  patchBinding: (binding: DataBindingItem) =>
    store.patchNodeDataBinding({ nodeId: props.node.id, binding }),
  resolveFreshNode: () => {
    const node = store.nodes.find((item) => item.id === props.node.id);
    return node ? (structuredClone(node) as NodeInstance) : null;
  },
});
</script>

<template>
  <div :class="['mt-3', ui.card, !enabled ? 'opacity-60' : '']">
    <div class="flex items-center justify-between">
      <div :class="ui.fieldLabel">{{ dataBindingsMessages.title }}</div>
      <button type="button" :class="ui.buttonPrimary" :disabled="!enabled" @click="onAdd">
        {{ dataBindingsMessages.add }}
      </button>
    </div>

    <div v-if="!props.node.businessData.deviceInfo.isBound" class="mt-1" :class="ui.helperText">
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
        :draft="draftById[binding.id] ?? null"
        :enabled="enabled"
        :on-remove="onRemove"
        :on-focus="onFocus"
        :on-input="onInput"
        :on-align-change="onAlignChange"
        :on-visible-change="onVisibleChange"
        :on-blur="onBlur"
        :on-keydown="onKeydown"
      />
    </div>
  </div>
</template>
