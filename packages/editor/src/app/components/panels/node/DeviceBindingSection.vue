<script setup lang="ts">
import { computed, ref, watch, nextTick, useId } from "vue";
import {
  motionBindingFields,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  validateNodeDeviceBindingInput,
  type DataDeviceListItem,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import DeviceSelect from "../../dataSources/DeviceSelect.vue";
import { formatDataBindingProblem, formatMessage } from "../../dataSources/dataSourceMessages";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const deviceBindingMessages = computed(() => uiRuntime.messages.deviceBinding);
const dsMessages = computed(() => uiRuntime.messages.dataSources);

const serviceRef = computed(() => uiRuntime.dataSources?.service ?? null);
const serviceRevisionRef = computed(() => uiRuntime.dataSources?.revision ?? "0:0");

const nodeBinding = computed(() => {
  void store.documentRevision;
  return getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id);
});

const allConnections = computed(() => {
  void store.documentRevision;
  return Object.values(store.dataSources.connections);
});

const readyConnections = computed(() =>
  allConnections.value
    .filter((connection) => hasStandardDeviceEndpoints(connection))
    .sort((left, right) => left.name.localeCompare(right.name)),
);

const savedConnection = computed(() => {
  const binding = nodeBinding.value;
  if (!binding) return null;
  const connections = store.dataSources.connections;
  return Object.prototype.hasOwnProperty.call(connections, binding.connectionId)
    ? (connections[binding.connectionId] ?? null)
    : null;
});

const savedConnectionReady = computed(() =>
  savedConnection.value ? hasStandardDeviceEndpoints(savedConnection.value) : false,
);

const selectedConnectionId = ref("");
const listRefresh = ref(0);
const errorMessage = ref<string | null>(null);
const action = ref<"change" | "confirm" | null>(null);
const picker = ref<HTMLElement | null>(null);
const cancelButton = ref<HTMLButtonElement | null>(null);
const unbindButton = ref<HTMLButtonElement | null>(null);
const warningId = useId();
const pointCount = computed(() => props.node.businessData.dataBindings.length);
function resetAction() {
  action.value = null;
  selectedConnectionId.value = "";
  errorMessage.value = null;
}
watch(
  [() => nodeBinding.value?.connectionId, () => nodeBinding.value?.deviceId, () => props.editable],
  resetAction,
);
watch(pointCount, () => {
  if (action.value === "confirm") resetAction();
});
async function changeDevice() {
  resetAction();
  action.value = "change";
  selectedConnectionId.value = savedConnectionReady.value
    ? (nodeBinding.value?.connectionId ?? "")
    : "";
  await nextTick();
  const region = picker.value;
  (region?.querySelector<HTMLElement>('select, [role="combobox"]') ?? region)?.focus();
}
async function requestUnbind() {
  if (!props.editable) return;
  if (!pointCount.value && !fields.value) return handleUnbind();
  action.value = "confirm";
  await nextTick();
  cancelButton.value?.focus();
}
async function cancelUnbind() {
  resetAction();
  await nextTick();
  unbindButton.value?.focus();
}
const showPicker = computed(() => !nodeBinding.value || action.value === "change");
const activeConnection = computed(() => {
  if (!showPicker.value)
    return savedConnectionReady.value ? (savedConnection.value ?? undefined) : undefined;
  const ready = readyConnections.value;
  return ready.length === 1
    ? ready[0]
    : ready.find((connection) => connection.id === selectedConnectionId.value);
});
const effectiveConnectionId = computed(() => activeConnection.value?.id ?? "");

const deviceList = useDeviceEndpoint(
  { service: serviceRef, revision: serviceRevisionRef },
  () => activeConnection.value,
  "deviceList",
  () => listRefresh.value,
);

const fields = computed(() => motionBindingFields(props.node).join(", "));
const disabledFields = computed(() => motionBindingFields(props.node, true).join(", "));
const compare = computed(() => props.editable && action.value === "change" && fields.value);
const endpoints = { service: serviceRef, revision: serviceRevisionRef };
const oldFields = useDeviceEndpoint(
  endpoints,
  () =>
    compare.value && savedConnectionReady.value ? (savedConnection.value ?? undefined) : undefined,
  "deviceRealtime",
  () => listRefresh.value,
);
const same = computed(() => activeConnection.value?.id === nodeBinding.value?.connectionId);
const newFields = useDeviceEndpoint(
  endpoints,
  () => (compare.value && !same.value ? activeConnection.value : undefined),
  "deviceRealtime",
  () => listRefresh.value,
);
const candidates = computed(() => (same.value ? oldFields.value : newFields.value));
const loadingFields = computed(() =>
  Boolean(compare.value && ((savedConnectionReady.value && !oldFields.value) || !candidates.value)),
);
const activeBoundDevice = computed<DataDeviceListItem | null>(() => {
  const binding = nodeBinding.value;
  const connection = activeConnection.value;
  const currentList = deviceList.value;
  if (binding && connection && binding.connectionId === connection.id && currentList?.ok) {
    return currentList.records.find((device) => device.deviceId === binding.deviceId) ?? null;
  }
  return null;
});

const savedDeviceName = computed(() => {
  const binding = nodeBinding.value;
  if (!binding) return null;
  return uiRuntime.dataSources?.service.getDeviceName(binding.connectionId, binding.deviceId);
});

const bindingNotice = computed(() => {
  const binding = nodeBinding.value;
  if (!binding) return null;
  const msg = dsMessages.value;
  if (!savedConnection.value)
    return formatMessage(msg.bindingNoticeConnectionMissing, {
      connectionId: binding.connectionId,
    });
  if (!savedConnectionReady.value)
    return formatMessage(msg.bindingNoticeEndpointsIncomplete, {
      name: savedConnection.value.name,
    });
  if (activeConnection.value?.id !== binding.connectionId || !deviceList.value) return null;
  if (!deviceList.value.ok)
    return showPicker.value
      ? null
      : formatMessage(msg.bindingDeviceLoadFailed, { detail: deviceList.value.message });
  // A successful test in the source panel may supersede this picker’s list.
  return savedDeviceName.value
    ? null
    : formatMessage(msg.bindingNoticeMissingInList, { deviceId: binding.deviceId });
});

const switchingSourceBeforePick = computed(() =>
  Boolean(
    nodeBinding.value &&
    activeConnection.value &&
    nodeBinding.value.connectionId !== activeConnection.value.id,
  ),
);

const isBound = computed(() => Boolean(nodeBinding.value));

function selectConnection(event: Event): void {
  selectedConnectionId.value = (event.target as HTMLSelectElement).value;
  errorMessage.value = null;
}

function handleSelectDevice(device: DataDeviceListItem): void {
  if (!props.editable) return;
  const connection = activeConnection.value;
  if (!connection) return;
  const currentBinding = nodeBinding.value;
  if (
    currentBinding &&
    currentBinding.connectionId === connection.id &&
    currentBinding.deviceId === device.deviceId
  ) {
    resetAction();
    return;
  }
  const validation = validateNodeDeviceBindingInput(
    { dataSources: store.dataSources, nodes: store.nodes },
    {
      nodeId: props.node.id,
      connectionId: connection.id,
      deviceId: device.deviceId,
    },
  );
  if (!validation.ok || !validation.value) {
    errorMessage.value = formatDataBindingProblem(dsMessages.value, validation.problems[0]!);
    return;
  }
  if (loadingFields.value) return;
  const previous = oldFields.value?.ok
    ? oldFields.value.records.find((item) => item.deviceId === currentBinding?.deviceId)
    : undefined;
  const target = candidates.value?.ok
    ? candidates.value.records.find((item) => item.deviceId === device.deviceId)
    : undefined;
  const result = store.setNodeDeviceBinding({
    ...validation.value,
    ...(currentBinding && previous && target
      ? { comparison: { previousConnectionId: currentBinding.connectionId, previous, target } }
      : {}),
  });
  if (result.status === "failed") {
    errorMessage.value = formatMessage(dsMessages.value.bindingProblemCommandFailed, {
      detail: result.domainError?.message ?? result.message,
    });
    return;
  }
  resetAction();
}

function handleUnbind(): void {
  if (!props.editable || !nodeBinding.value) return;
  const result = store.clearNodeDeviceBinding({ nodeId: props.node.id });
  if (result.status === "failed") {
    errorMessage.value = formatMessage(dsMessages.value.bindingProblemCommandFailed, {
      detail: result.domainError?.message ?? result.message,
    });
    return;
  }
  resetAction();
}

function openDataSources(): void {
  uiRuntime.dataSources?.openDataSourcesPanel();
}
</script>

<template>
  <section class="ek-property-group" :aria-label="deviceBindingMessages.title">
    <div class="flex items-center justify-between">
      <div :class="ui.fieldLabel">{{ deviceBindingMessages.title }}</div>
      <div class="text-[11px] font-medium" :class="isBound ? ui.statusSuccess : ui.statusMuted">
        {{ isBound ? deviceBindingMessages.bound : deviceBindingMessages.unbound }}
      </div>
    </div>

    <div class="mt-2 space-y-2">
      <p v-if="action === 'change' && fields" role="status">
        {{ formatMessage(deviceBindingMessages.motionChange, { fields }) }}
      </p>
      <p v-else-if="disabledFields" role="status">
        {{ formatMessage(deviceBindingMessages.motionDisabled, { fields: disabledFields }) }}
      </p>
      <section
        v-if="nodeBinding"
        class="ek-device-card"
        :aria-label="dsMessages.bindingCurrentLabel"
      >
        <strong>{{ savedDeviceName || nodeBinding.deviceId }}</strong>
        <small v-if="savedDeviceName && savedDeviceName !== nodeBinding.deviceId">{{
          nodeBinding.deviceId
        }}</small>
        <span>{{ savedConnection?.name ?? nodeBinding.connectionId }}</span>
        <div v-if="bindingNotice" class="ek-ds-notice" role="status">
          <p>{{ bindingNotice }}</p>
          <div class="ek-device-actions">
            <button
              v-if="savedConnectionReady"
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable"
              @click="listRefresh++"
            >
              {{ dsMessages.bindingDeviceRetry }}
            </button>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable"
              @click="openDataSources"
            >
              {{ dsMessages.bindingOpenDataSources }}
            </button>
          </div>
        </div>
        <div
          v-if="action === 'confirm'"
          role="alertdialog"
          :aria-label="deviceBindingMessages.confirmUnbind"
          :aria-describedby="warningId"
          class="ek-ds-notice"
          @keydown.esc.stop.prevent="cancelUnbind"
        >
          <p :id="warningId">
            {{ formatMessage(deviceBindingMessages.unbindWarning, { count: pointCount }) }}
            {{ fields && formatMessage(deviceBindingMessages.motionUnbind, { fields }) }}
          </p>
          <div class="ek-device-actions">
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable"
              @click="handleUnbind"
            >
              {{ deviceBindingMessages.confirmUnbind }}
            </button>
            <button
              ref="cancelButton"
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              @click="cancelUnbind"
            >
              {{ deviceBindingMessages.cancelUnbind }}
            </button>
          </div>
        </div>
        <div v-else class="ek-device-actions">
          <button
            type="button"
            class="ek-ds-btn ek-ds-btn--secondary"
            :disabled="!editable || (!showPicker && !readyConnections.length)"
            :aria-expanded="showPicker"
            @click="showPicker ? resetAction() : changeDevice()"
          >
            {{
              showPicker ? deviceBindingMessages.cancelChange : deviceBindingMessages.changeDevice
            }}
          </button>
          <button
            ref="unbindButton"
            type="button"
            class="ek-ds-btn ek-ds-btn--secondary"
            :disabled="!editable"
            @click="requestUnbind"
          >
            {{ dsMessages.bindingUnbind }}
          </button>
        </div>
      </section>
      <div
        v-if="showPicker && readyConnections.length === 0 && !bindingNotice"
        class="ek-ds-binding-empty"
      >
        <p>
          {{
            allConnections.length === 0
              ? dsMessages.bindingNoReadySourcesEmpty
              : dsMessages.bindingNoReadySourcesIncomplete
          }}
        </p>
        <button
          type="button"
          class="ek-ds-btn ek-ds-btn--primary"
          :disabled="!editable"
          @click="openDataSources"
        >
          {{ dsMessages.bindingOpenDataSources }}
        </button>
      </div>
      <div
        v-else-if="showPicker && readyConnections.length"
        ref="picker"
        class="ek-property-stack"
        tabindex="-1"
      >
        <label v-if="readyConnections.length > 1" class="ek-ds-field">
          <span class="ek-ds-field-label">{{ dsMessages.bindingSourceLabel }}</span>
          <select
            class="ek-ds-select"
            :aria-label="dsMessages.bindingSourceLabel"
            :disabled="!editable"
            :value="effectiveConnectionId"
            @change="selectConnection"
          >
            <option value="">{{ dsMessages.bindingSourcePlaceholder }}</option>
            <option
              v-for="connection in readyConnections"
              :key="connection.id"
              :value="connection.id"
            >
              {{ connection.name }}
            </option>
          </select>
        </label>

        <p v-if="switchingSourceBeforePick && activeConnection" class="ek-ds-hint" role="status">
          {{ formatMessage(dsMessages.bindingSwitchHint, { source: activeConnection.name }) }}
        </p>

        <div v-if="activeConnection" class="ek-ds-binding-device-group">
          <div class="ek-ds-binding-device-header">
            <span class="ek-ds-field-label">{{
              readyConnections.length === 1 ? activeConnection.name : dsMessages.bindingDeviceLabel
            }}</span>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable || deviceList === undefined"
              @click="listRefresh += 1"
            >
              {{ dsMessages.bindingDeviceRefresh }}
            </button>
          </div>

          <p v-if="deviceList === undefined" class="ek-ds-hint" role="status">
            {{ dsMessages.bindingDeviceLoading }}
          </p>

          <div
            v-else-if="!deviceList.ok"
            class="ek-ds-notice ek-ds-notice--error"
            data-tone="error"
            role="alert"
          >
            <p>
              {{
                formatMessage(dsMessages.bindingDeviceLoadFailed, {
                  detail: deviceList.message,
                })
              }}
            </p>
            <div class="ek-ds-notice-actions">
              <button
                type="button"
                class="ek-ds-btn ek-ds-btn--secondary"
                :disabled="!editable"
                @click="listRefresh += 1"
              >
                {{ dsMessages.bindingDeviceRetry }}
              </button>
            </div>
          </div>

          <p v-else-if="deviceList.records.length === 0" class="ek-ds-hint" role="status">
            {{ dsMessages.bindingDeviceListEmpty }}
          </p>

          <DeviceSelect
            v-else
            :key="activeConnection.id"
            :items="deviceList.records"
            :value="activeBoundDevice"
            :label="dsMessages.bindingDeviceSearch"
            :empty="dsMessages.bindingDeviceEmpty"
            :disabled="!editable || loadingFields"
            @select="handleSelectDevice"
          />
        </div>
      </div>

      <p v-if="errorMessage" class="ek-ds-field-error" role="alert">{{ errorMessage }}</p>
    </div>
  </section>
</template>
