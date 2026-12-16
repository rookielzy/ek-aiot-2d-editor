<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import {
  deviceRealtimeToCatalogProperties,
  type CatalogPickerItem,
  type CatalogProperty,
  type DataDeviceRealtimeItem,
  type DeviceRealtimeCatalogProperty,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { startDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { formatMessage } from "../../dataSources/dataSourceMessages";
import CatalogPicker from "./CatalogPicker.vue";

const props = defineProps<{
  deviceId: string;
  propertyId: string;
  name: string;
  editable: boolean;
  connectionId?: string | null;
  adding?: boolean;
  label?: string;
}>();

const emit = defineEmits<{ select: [item: CatalogProperty]; cancel: [] }>();
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.dataBindings);
const dsMsg = computed(() => runtime.messages.dataSources);
const manual = ref("");
const validManual = computed(() => Boolean(manual.value.trim()) && !manual.value.includes(":"));

const boundConnection = computed(() => {
  void store.documentRevision;
  if (!props.connectionId) return null;
  const connections = store.dataSources.connections;
  return Object.prototype.hasOwnProperty.call(connections, props.connectionId)
    ? (connections[props.connectionId] ?? null)
    : null;
});

const hasRealtimeSource = computed(() =>
  Boolean(boundConnection.value?.deviceEndpoints?.deviceRealtime),
);

const realtimeLoading = ref(false);
const realtimeError = ref<string | null>(null);
const realtimeDevice = shallowRef<DataDeviceRealtimeItem | null>(null);
const realtimeMissingDevice = ref(false);
let cancelRead: (() => void) | null = null;

function stopRealtimeRead(): void {
  cancelRead?.();
  cancelRead = null;
}

function hydrateCachedRealtime(): void {
  const service = runtime.dataSources?.service;
  if (!service || !props.connectionId || !props.deviceId) return;
  const cached = service.getDeviceRealtime(props.connectionId, props.deviceId);
  if (cached.status === "ready" && cached.device) {
    realtimeDevice.value = cached.device;
    realtimeMissingDevice.value = false;
  }
}

function triggerRealtimeRead(): void {
  stopRealtimeRead();
  const connection = boundConnection.value;
  if (!connection || !connection.deviceEndpoints?.deviceRealtime) {
    realtimeLoading.value = false;
    realtimeError.value = null;
    realtimeDevice.value = null;
    realtimeMissingDevice.value = false;
    return;
  }
  hydrateCachedRealtime();
  realtimeLoading.value = true;
  realtimeError.value = null;
  realtimeMissingDevice.value = false;
  const targetDeviceId = props.deviceId;
  cancelRead = startDeviceEndpoint(
    runtime.dataSources?.service,
    connection,
    "deviceRealtime",
    (result) => {
      realtimeLoading.value = false;
      if (!result.ok) {
        realtimeError.value = formatMessage(dsMsg.value.realtimeFieldsLoadFailed, {
          detail: result.message,
        });
        return;
      }
      const matched = result.records.find((item) => item.deviceId === targetDeviceId) ?? null;
      realtimeDevice.value = matched;
      realtimeMissingDevice.value = matched === null;
    },
  );
}

const realtimeProperties = computed<readonly DeviceRealtimeCatalogProperty[]>(() => {
  if (!realtimeDevice.value) return [];
  return deviceRealtimeToCatalogProperties(realtimeDevice.value, {
    runningStatusLabel: dsMsg.value.runningStatusLabel,
  });
});

const realtimeNotice = computed<string | null>(() => {
  if (!hasRealtimeSource.value || realtimeLoading.value || realtimeError.value) return null;
  if (realtimeMissingDevice.value && props.deviceId) {
    return formatMessage(dsMsg.value.realtimeFieldsMissingDevice, { deviceId: props.deviceId });
  }
  if (
    realtimeDevice.value &&
    props.propertyId &&
    !realtimeProperties.value.some((item) => item.propertyId === props.propertyId)
  ) {
    return formatMessage(dsMsg.value.realtimeFieldsFieldOmitted, {
      propertyId: props.propertyId,
    });
  }
  return null;
});

watch(
  [() => props.connectionId, () => props.deviceId],
  () => {
    stopRealtimeRead();
    realtimeLoading.value = false;
    realtimeError.value = null;
    realtimeDevice.value = null;
    realtimeMissingDevice.value = false;
    hydrateCachedRealtime();
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  stopRealtimeRead();
});

function select(item: CatalogPickerItem) {
  emit("select", { propertyId: item.id, name: item.name, unit: item.unit });
}

function confirm() {
  if (props.editable && validManual.value) emit("select", { propertyId: manual.value.trim() });
}
</script>

<template>
  <CatalogPicker
    :property-device-id="deviceId"
    :selected-id="propertyId"
    :name="name"
    :editable="editable"
    :auto-open="adding"
    :label="label ?? msg.selectProperty"
    :realtime-properties="realtimeProperties"
    :has-realtime-source="hasRealtimeSource"
    :realtime-loading="realtimeLoading"
    :realtime-error="realtimeError"
    :realtime-notice="realtimeNotice"
    @open="triggerRealtimeRead"
    @refresh="triggerRealtimeRead"
    @select="select"
  />
  <template v-if="adding">
    <details>
      <summary :class="ui.helperText">{{ runtime.messages.deviceBinding.manualBinding }}</summary>
      <label :class="ui.fieldLabel"
        >{{ runtime.messages.dataBindingCard.propertyId }}
        <input
          v-model="manual"
          :class="ui.input"
          :disabled="!editable"
          @keydown.enter.prevent.stop="confirm"
        />
      </label>
      <div v-if="manual.includes(':')" role="alert" :class="ui.helperText">
        {{ msg.invalidPropertyId }}
      </div>
      <button
        type="button"
        :class="ui.buttonSecondaryCompact"
        :disabled="!editable || !validManual"
        @click="confirm"
      >
        {{ msg.confirmManual }}
      </button>
    </details>
    <button type="button" :class="ui.buttonSecondaryCompact" @click="emit('cancel')">
      {{ msg.cancelSelection }}
    </button>
  </template>
</template>
