<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { useDeviceDraft } from "../../../composables/useDeviceDraft";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeRef = computed(() => props.node);
const editableRef = computed(() => props.editable);
const deviceBindingMessages = computed(() => uiRuntime.messages.deviceBinding);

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
  <div :class="[ui.card, !editable ? 'opacity-60' : '']">
    <div class="flex items-center justify-between">
      <div :class="ui.fieldLabel">{{ deviceBindingMessages.title }}</div>
      <div
        class="text-[11px] font-medium"
        :class="node.businessData.deviceInfo.isBound ? ui.statusSuccess : ui.statusMuted"
      >
        {{
          node.businessData.deviceInfo.isBound
            ? deviceBindingMessages.bound
            : deviceBindingMessages.unbound
        }}
      </div>
    </div>

    <div class="mt-2 space-y-2">
      <label class="block">
        <div :class="ui.fieldLabel">{{ deviceBindingMessages.deviceId }}</div>
        <input
          :class="ui.input"
          type="text"
          :placeholder="deviceBindingMessages.deviceIdPlaceholder"
          :disabled="!editable"
          :value="draft.deviceId"
          @focus="onFocus('deviceId')"
          @input="onInput('deviceId', ($event.target as HTMLInputElement).value)"
          @blur="onBlur"
          @keydown="onKeydown('deviceId', $event)"
        />
        <div class="mt-1" :class="ui.helperText">{{ deviceBindingMessages.deviceIdHelper }}</div>
      </label>

      <label class="block">
        <div :class="ui.fieldLabel">{{ deviceBindingMessages.deviceName }}</div>
        <input
          :class="ui.input"
          type="text"
          :placeholder="deviceBindingMessages.deviceNamePlaceholder"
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
