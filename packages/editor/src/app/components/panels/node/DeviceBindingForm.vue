<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  validateNodeDeviceBindingInput,
  type CatalogDevice,
  type DataDeviceListItem,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { useDeviceDraft } from "../../../composables/useDeviceDraft";
import { useDeviceEndpoint } from "../../../composables/useDeviceEndpoint";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import DeviceSelect from "../../dataSources/DeviceSelect.vue";
import { formatDataBindingProblem, formatMessage } from "../../dataSources/dataSourceMessages";
import DeviceCatalogPicker from "./DeviceCatalogPicker.vue";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeRef = computed(() => props.node);
const editableRef = computed(() => props.editable);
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

const selectedConnectionId = ref<string>(
  nodeBinding.value && savedConnectionReady.value ? nodeBinding.value.connectionId : "",
);
const listRefresh = ref(0);
const statusMessage = ref<string | null>(null);
const errorMessage = ref<string | null>(null);
const knownDeviceNames = ref<Record<string, string>>({});

let lastSynced = {
  nodeId: props.node.id,
  connectionId: nodeBinding.value?.connectionId ?? null,
};

watch(
  [
    () => props.node.id,
    () => nodeBinding.value?.connectionId ?? null,
    savedConnectionReady,
    selectedConnectionId,
  ],
  ([nextNodeId, nextConnectionId, ready, currentSelected]) => {
    if (lastSynced.nodeId !== nextNodeId) {
      lastSynced = { nodeId: nextNodeId, connectionId: nextConnectionId };
      selectedConnectionId.value = nextConnectionId && ready ? nextConnectionId : "";
      statusMessage.value = null;
      errorMessage.value = null;
      return;
    }
    if (lastSynced.connectionId !== nextConnectionId) {
      lastSynced = { nodeId: nextNodeId, connectionId: nextConnectionId };
      if (nextConnectionId && ready) {
        selectedConnectionId.value = nextConnectionId;
      }
      return;
    }
    if (!currentSelected && nextConnectionId && ready) {
      selectedConnectionId.value = nextConnectionId;
    }
  },
);

const activeConnection = computed(() =>
  readyConnections.value.find((connection) => connection.id === selectedConnectionId.value),
);
const effectiveConnectionId = computed(() => activeConnection.value?.id ?? "");

const deviceList = useDeviceEndpoint(
  { service: serviceRef, revision: serviceRevisionRef },
  () => activeConnection.value,
  "deviceList",
  () => listRefresh.value,
);

function deviceNameCacheKey(connectionId: string, deviceId: string): string {
  return `${connectionId}\0${deviceId}`;
}

watch(
  [() => activeConnection.value?.id, deviceList],
  ([connectionId, nextList]) => {
    if (!connectionId || !nextList?.ok || nextList.records.length === 0) return;
    let changed = false;
    const next = { ...knownDeviceNames.value };
    for (const device of nextList.records) {
      const key = deviceNameCacheKey(connectionId, device.deviceId);
      if (next[key] !== device.deviceName) {
        next[key] = device.deviceName;
        changed = true;
      }
    }
    if (changed) {
      knownDeviceNames.value = next;
    }
  },
  { immediate: true },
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
  return (
    activeBoundDevice.value?.deviceName ??
    knownDeviceNames.value[deviceNameCacheKey(binding.connectionId, binding.deviceId)] ??
    null
  );
});

const savedDeviceMissingInList = computed(() =>
  Boolean(
    nodeBinding.value &&
    activeConnection.value &&
    nodeBinding.value.connectionId === activeConnection.value.id &&
    deviceList.value?.ok &&
    !activeBoundDevice.value,
  ),
);

const switchingSourceBeforePick = computed(() =>
  Boolean(
    nodeBinding.value &&
    activeConnection.value &&
    nodeBinding.value.connectionId !== activeConnection.value.id,
  ),
);

const isBound = computed(() =>
  Boolean(nodeBinding.value || props.node.businessData.deviceInfo.isBound),
);

const showManualFallbackOpen = computed(() =>
  Boolean(
    uiRuntime.bindingCatalog || (props.node.businessData.deviceInfo.isBound && !nodeBinding.value),
  ),
);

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
    return;
  }
  const hadBinding = Boolean(currentBinding);
  const validation = validateNodeDeviceBindingInput(
    { dataSources: store.dataSources, nodes: store.nodes },
    {
      nodeId: props.node.id,
      connectionId: connection.id,
      deviceId: device.deviceId,
    },
  );
  if (!validation.ok || !validation.value) {
    statusMessage.value = null;
    errorMessage.value = formatDataBindingProblem(dsMessages.value, validation.problems[0]!);
    return;
  }
  const result = store.setNodeDeviceBinding(validation.value);
  if (result.status === "failed") {
    statusMessage.value = null;
    errorMessage.value = formatMessage(dsMessages.value.bindingProblemCommandFailed, {
      detail: result.domainError?.message ?? result.message,
    });
    return;
  }
  knownDeviceNames.value = {
    ...knownDeviceNames.value,
    [deviceNameCacheKey(connection.id, device.deviceId)]: device.deviceName,
  };
  errorMessage.value = null;
  statusMessage.value = hadBinding
    ? dsMessages.value.bindingStatusUpdated
    : dsMessages.value.bindingStatusSaved;
}

function handleUnbind(): void {
  if (!props.editable || !nodeBinding.value) return;
  const result = store.clearNodeDeviceBinding({ nodeId: props.node.id });
  if (result.status === "failed") {
    statusMessage.value = null;
    errorMessage.value = formatMessage(dsMessages.value.bindingProblemCommandFailed, {
      detail: result.domainError?.message ?? result.message,
    });
    return;
  }
  errorMessage.value = null;
  statusMessage.value = dsMessages.value.bindingStatusRemoved;
}

function openDataSources(): void {
  uiRuntime.dataSources?.openDataSourcesPanel();
}

const { deviceId, deviceName } = useDeviceDraft({
  node: nodeRef,
  editable: editableRef,
  commit: ({ deviceId, deviceName }) => {
    return store.patchNodeDeviceInfo({ id: props.node.id, deviceId, deviceName });
  },
});
const deviceIdValue = deviceId.value;
const deviceNameValue = deviceName.value;

function selectCatalogDevice(item: CatalogDevice): void {
  if (
    !props.editable ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== props.node.id
  ) {
    return;
  }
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
      <div class="text-[11px] font-medium" :class="isBound ? ui.statusSuccess : ui.statusMuted">
        {{ isBound ? deviceBindingMessages.bound : deviceBindingMessages.unbound }}
      </div>
    </div>

    <div class="mt-2 space-y-2">
      <p class="ek-ds-hint">{{ dsMessages.bindingSectionDescription }}</p>

      <section
        v-if="nodeBinding"
        class="ek-ds-binding-summary"
        :aria-label="dsMessages.bindingCurrentLabel"
      >
        <div class="ek-ds-binding-summary-header">
          <strong>{{ dsMessages.bindingCurrentLabel }}</strong>
          <button
            type="button"
            class="ek-ds-btn ek-ds-btn--secondary"
            :disabled="!editable"
            @click="handleUnbind"
          >
            {{ dsMessages.bindingUnbind }}
          </button>
        </div>

        <dl class="ek-ds-facts">
          <div>
            <dt>{{ dsMessages.bindingCurrentSource }}</dt>
            <dd>{{ savedConnection?.name ?? nodeBinding.connectionId }}</dd>
          </div>
          <div v-if="savedDeviceName">
            <dt>{{ dsMessages.bindingCurrentDevice }}</dt>
            <dd>{{ savedDeviceName }}</dd>
          </div>
          <div>
            <dt>{{ dsMessages.bindingCurrentDeviceId }}</dt>
            <dd>{{ nodeBinding.deviceId }}</dd>
          </div>
        </dl>

        <div v-if="!savedConnection" class="ek-ds-notice" role="status">
          <p>
            {{
              formatMessage(dsMessages.bindingNoticeConnectionMissing, {
                connectionId: nodeBinding.connectionId,
              })
            }}
          </p>
          <div class="ek-ds-notice-actions">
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

        <div v-else-if="!savedConnectionReady" class="ek-ds-notice" role="status">
          <p>
            {{
              formatMessage(dsMessages.bindingNoticeEndpointsIncomplete, {
                name: savedConnection.name,
              })
            }}
          </p>
          <div class="ek-ds-notice-actions">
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

        <div v-if="savedDeviceMissingInList" class="ek-ds-notice" role="status">
          <p>
            {{
              formatMessage(dsMessages.bindingNoticeMissingInList, {
                deviceId: nodeBinding.deviceId,
              })
            }}
          </p>
          <div class="ek-ds-notice-actions">
            <button type="button" class="ek-ds-btn ek-ds-btn--secondary" @click="listRefresh += 1">
              {{ dsMessages.bindingDeviceRetry }}
            </button>
          </div>
        </div>
      </section>

      <div v-if="readyConnections.length === 0" class="ek-ds-binding-empty">
        <strong>{{ dsMessages.bindingNoReadySourcesTitle }}</strong>
        <p>
          {{
            allConnections.length === 0
              ? dsMessages.bindingNoReadySourcesEmpty
              : dsMessages.bindingNoReadySourcesIncomplete
          }}
        </p>
        <div v-if="editable">
          <button type="button" class="ek-ds-btn ek-ds-btn--secondary" @click="openDataSources">
            {{ dsMessages.bindingOpenDataSources }}
          </button>
        </div>
      </div>

      <template v-else>
        <label class="ek-ds-field">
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
            <span class="ek-ds-field-label">{{ dsMessages.bindingDeviceLabel }}</span>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="deviceList === undefined"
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
            :disabled="!editable"
            @select="handleSelectDevice"
          />
        </div>
      </template>

      <p v-if="errorMessage" class="ek-ds-field-error" role="alert">{{ errorMessage }}</p>
      <p v-if="statusMessage" class="ek-ds-status-banner" role="status">{{ statusMessage }}</p>

      <details :open="showManualFallbackOpen ? true : undefined" class="space-y-2 pt-1">
        <summary :class="ui.helperText">{{ dsMessages.manualOrCatalogSection }}</summary>
        <div class="mt-2 space-y-2">
          <DeviceCatalogPicker
            :key="`${node.id}:${uiRuntime.bindingCatalogEpoch ?? 0}`"
            :device-id="node.businessData.deviceInfo.deviceId ?? ''"
            :name="node.businessData.deviceInfo.deviceName ?? ''"
            :editable="editable"
            @select="selectCatalogDevice"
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
              <div class="mt-1" :class="ui.helperText">
                {{ deviceBindingMessages.deviceIdHelper }}
              </div>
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
      </details>
    </div>
  </section>
</template>
