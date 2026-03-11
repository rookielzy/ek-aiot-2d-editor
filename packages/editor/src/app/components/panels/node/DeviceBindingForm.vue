<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { useDeviceDraft } from "../../../composables/useDeviceDraft";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const nodeRef = computed(() => props.node);
const editableRef = computed(() => props.editable);

const { draft, onFocus, onInput, onBlur, onKeydown } = useDeviceDraft({
  node: nodeRef,
  editable: editableRef,
  commit: ({ deviceId, deviceName }) => {
    store.patchNodeDeviceInfo({ id: props.node.id, deviceId, deviceName });
    return store.nodes.find((item) => item.id === props.node.id) ?? null;
  },
});
</script>

<template>
  <div class="rounded border p-2" :class="!editable ? 'opacity-60' : ''">
    <div class="flex items-center justify-between">
      <div class="text-slate-600">设备绑定</div>
      <div
        class="text-[11px] font-medium"
        :class="node.businessData.deviceInfo.isBound ? 'text-emerald-600' : 'text-slate-500'"
      >
        {{ node.businessData.deviceInfo.isBound ? "已绑定" : "未绑定" }}
      </div>
    </div>

    <div class="mt-2 space-y-2">
      <label class="block">
        <div class="text-slate-600">设备 ID</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          placeholder="如 TOWER_01"
          :disabled="!editable"
          :value="draft.deviceId"
          @focus="onFocus('deviceId')"
          @input="onInput('deviceId', ($event.target as HTMLInputElement).value)"
          @blur="onBlur"
          @keydown="onKeydown('deviceId', $event)"
        />
        <div class="mt-1 text-[11px] text-slate-500">用于数据订阅唯一标识</div>
      </label>

      <label class="block">
        <div class="text-slate-600">设备名称</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          placeholder="如 1号冷却塔"
          :disabled="!editable"
          :value="draft.deviceName"
          @focus="onFocus('deviceName')"
          @input="onInput('deviceName', ($event.target as HTMLInputElement).value)"
          @blur="onBlur"
          @keydown="onKeydown('deviceName', $event)"
        />
      </label>
    </div>
  </div>
</template>
