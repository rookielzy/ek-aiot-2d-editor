<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { useDeviceDraft } from "../../../composables/useDeviceDraft";
import DeviceCatalogPicker from "./DeviceCatalogPicker.vue";
import type { CatalogDevice } from "@ek-aiot/2d-editor-core";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeRef = computed(() => props.node);
const editableRef = computed(() => props.editable);
const deviceBindingMessages = computed(() => uiRuntime.messages.deviceBinding);

const { deviceId, deviceName } = useDeviceDraft({
  node: nodeRef,
  editable: editableRef,
  commit: ({ deviceId, deviceName }) => {
    return store.patchNodeDeviceInfo({ id: props.node.id, deviceId, deviceName });
  },
});
const deviceIdValue = deviceId.value;
const deviceNameValue = deviceName.value;
function selectDevice(item: CatalogDevice) {
  if (
    !props.editable ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== props.node.id
  )
    return;
  deviceId.cancel();
  deviceName.cancel();
  store.patchNodeDeviceInfo({
    id: props.node.id,
    deviceId: item.deviceId,
    deviceName: item.name?.trim() || props.node.businessData.deviceInfo.deviceName || "",
  });
}
</script>

<template>
  <section class="ek-property-group" :aria-label="deviceBindingMessages.title">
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
      <DeviceCatalogPicker
        :key="`${node.id}:${uiRuntime.bindingCatalogEpoch ?? 0}`"
        :device-id="node.businessData.deviceInfo.deviceId ?? ''"
        :name="node.businessData.deviceInfo.deviceName ?? ''"
        :editable="editable"
        @select="selectDevice"
      />
      <details>
        <summary :class="ui.helperText">{{ deviceBindingMessages.manualBinding }}</summary>
        <label class="block">
          <div :class="ui.fieldLabel">{{ deviceBindingMessages.deviceId }}</div>
          <input
            :class="ui.input"
            type="text"
            :aria-label="deviceBindingMessages.deviceId"
            :placeholder="deviceBindingMessages.deviceIdPlaceholder"
            :disabled="!editable"
            :value="deviceIdValue"
            @input="deviceId.onInput(($event.target as HTMLInputElement).value)"
            @blur="deviceId.onBlur"
            @keydown="deviceId.onKeydown"
          />
          <div class="mt-1" :class="ui.helperText">{{ deviceBindingMessages.deviceIdHelper }}</div>
        </label>
      </details>

      <label class="block">
        <div :class="ui.fieldLabel">{{ deviceBindingMessages.deviceName }}</div>
        <input
          :class="ui.input"
          type="text"
          :aria-label="deviceBindingMessages.deviceName"
          :placeholder="deviceBindingMessages.deviceNamePlaceholder"
          :disabled="!editable"
          :value="deviceNameValue"
          @input="deviceName.onInput(($event.target as HTMLInputElement).value)"
          @blur="deviceName.onBlur"
          @keydown="deviceName.onKeydown"
        />
      </label>
    </div>
  </section>
</template>
