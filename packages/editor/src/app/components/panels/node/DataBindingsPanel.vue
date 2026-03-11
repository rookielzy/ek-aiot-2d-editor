<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { DataBindingItem, NodeInstance } from "../../../../types/schema";
import DataBindingCard from "./DataBindingCard.vue";
import { useDataBindingDrafts } from "../../../composables/useDataBindingDrafts";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();

const nodeRef = computed(() => props.node);
const enabled = computed(
  () => props.editable && Boolean(props.node.businessData.deviceInfo.isBound),
);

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
  addBinding: () => store.addNodeDataBinding({ nodeId: props.node.id }),
  removeBinding: (bindingId) => store.removeNodeDataBinding({ nodeId: props.node.id, bindingId }),
  patchBinding: (binding: DataBindingItem) =>
    store.patchNodeDataBinding({ nodeId: props.node.id, binding }),
  resolveFreshNode: () => store.nodes.find((item) => item.id === props.node.id) ?? null,
});
</script>

<template>
  <div class="mt-3 rounded border p-2" :class="!enabled ? 'opacity-60' : ''">
    <div class="flex items-center justify-between">
      <div class="text-slate-600">动态测点挂载</div>
      <button
        type="button"
        class="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white disabled:bg-slate-300"
        :disabled="!enabled"
        @click="onAdd"
      >
        新增测点
      </button>
    </div>

    <div v-if="!props.node.businessData.deviceInfo.isBound" class="mt-1 text-[11px] text-slate-500">
      请先绑定设备后再配置测点
    </div>
    <div v-else-if="!props.editable" class="mt-1 text-[11px] text-slate-500">
      当前模式只读，不能修改测点配置
    </div>

    <div class="mt-2 space-y-2">
      <div v-if="node.businessData.dataBindings.length === 0" class="text-[11px] text-slate-500">
        暂无测点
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
