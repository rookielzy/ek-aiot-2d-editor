<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import {
  DATA_DEVICE_ENDPOINT_KINDS,
  connectionUsage,
  buildDataSourcesWorkspaceModel,
  createUniqueDataConnectionName,
  filterDataConnectionItems,
  type DataConnectionListItem,
  type DataDeviceEndpointKind,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import DataConnectionForm from "./DataConnectionForm.vue";
import DataQueryTester from "./DataQueryTester.vue";
import { formatMessage } from "./dataSourceMessages";

const props = defineProps<{
  editable: boolean;
}>();

const emit = defineEmits<{
  modalOpenChange: [open: boolean];
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataSources);

const search = ref("");
const panelRef = ref<HTMLElement | null>(null);
const status = ref("");
const connectionForm = ref<{ connectionId: string | null } | null>(null);
const tester = ref<{ connectionId: string; endpointKind: DataDeviceEndpointKind } | null>(null);
const focusTargetLabel = ref<string | null>(null);
const returnFocusEl = ref<HTMLElement | null>(null);

const workspace = computed(() => {
  void store.documentRevision;
  return buildDataSourcesWorkspaceModel(
    { dataSources: store.dataSources, nodes: store.nodes },
    { credentials: uiRuntime.dataSources?.credentials ?? [] },
  );
});

const visibleConnections = computed(() =>
  filterDataConnectionItems(workspace.value.connections, { query: search.value }),
);

const usage = computed(() => {
  void store.documentRevision;
  const snapshot = { dataSources: store.dataSources, nodes: store.nodes };
  return new Map(
    visibleConnections.value.map((connection) => {
      const references = connectionUsage(snapshot, connection.id);
      return [connection.id, references] as const;
    }),
  );
});

const modalOpen = computed(() => connectionForm.value !== null || tester.value !== null);

watch(
  modalOpen,
  (open) => {
    emit("modalOpenChange", open);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  emit("modalOpenChange", false);
});

watch(
  () => props.editable,
  (editable) => {
    if (!editable) {
      connectionForm.value = null;
      tester.value = null;
    }
  },
);

watch(
  () =>
    tester.value ? (store.dataSources.connections[tester.value.connectionId] ?? null) : undefined,
  (connection) => {
    if (tester.value && !connection) {
      tester.value = null;
    }
  },
);

watch(
  () =>
    connectionForm.value?.connectionId
      ? (store.dataSources.connections[connectionForm.value.connectionId] ?? null)
      : undefined,
  (connection) => {
    if (connectionForm.value?.connectionId && !connection) {
      connectionForm.value = null;
    }
  },
);

watch(focusTargetLabel, async (label) => {
  if (!label) return;
  await nextTick();
  const buttons = Array.from(panelRef.value?.querySelectorAll<HTMLButtonElement>("button") ?? []);
  const target = buttons.find(
    (button) => button.getAttribute("aria-label") === label || button.textContent?.trim() === label,
  );
  target?.focus();
  focusTargetLabel.value = null;
});

function rememberTrigger(event?: Event): void {
  const target = event?.currentTarget;
  if (target instanceof HTMLElement) {
    returnFocusEl.value = target;
  }
}

function restoreFocus(): void {
  void nextTick(() => {
    if (returnFocusEl.value?.isConnected) {
      returnFocusEl.value.focus();
      return;
    }
    const newButton = panelRef.value?.querySelector<HTMLButtonElement>("[data-ds-new-button]");
    newButton?.focus();
  });
}

function startNewConnection(event?: Event): void {
  if (!props.editable) return;
  rememberTrigger(event);
  tester.value = null;
  status.value = "";
  connectionForm.value = { connectionId: null };
}

function startEditConnection(connectionId: string, event?: Event): void {
  if (!props.editable) return;
  rememberTrigger(event);
  tester.value = null;
  status.value = "";
  connectionForm.value = { connectionId };
}

function closeConnectionForm(): void {
  connectionForm.value = null;
  restoreFocus();
}

function onConnectionSaved(connectionId: string, created: boolean): void {
  connectionForm.value = null;
  status.value = created ? msg.value.statusSaved : msg.value.statusUpdated;
  const saved = store.dataSources.connections[connectionId];
  if (saved) {
    focusTargetLabel.value = formatMessage(msg.value.actionEditAria, { name: saved.name });
  } else {
    restoreFocus();
  }
}

function startTester(
  connectionId: string,
  endpointKind: DataDeviceEndpointKind,
  event?: Event,
): void {
  if (!props.editable) return;
  rememberTrigger(event);
  connectionForm.value = null;
  tester.value = { connectionId, endpointKind };
  focusTargetLabel.value = null;
}

function closeTester(): void {
  const closedConnectionId = tester.value?.connectionId;
  tester.value = null;
  if (closedConnectionId && store.dataSources.connections[closedConnectionId]) {
    restoreFocus();
  }
}

function duplicateConnection(connection: DataConnectionListItem, event?: Event): void {
  if (!props.editable) return;
  rememberTrigger(event);
  const existingNames = Object.values(store.dataSources.connections).map((item) => item.name);
  const desiredName = formatMessage(msg.value.copySuffix, { name: connection.name });
  const uniqueName = createUniqueDataConnectionName(existingNames, desiredName);
  const result = store.duplicateDataConnection({
    connectionId: connection.id,
    name: uniqueName,
  });
  if (result.status === "failed") {
    status.value = formatMessage(msg.value.problemCommandFailed, {
      detail: result.domainError?.message ?? result.message,
    });
    return;
  }
  const copiedId = result.status === "changed" ? result.output?.connectionId : undefined;
  const copiedName = copiedId
    ? (store.dataSources.connections[copiedId]?.name ?? uniqueName)
    : uniqueName;
  connectionForm.value = null;
  tester.value = null;
  status.value = formatMessage(msg.value.statusDuplicated, { name: copiedName });
  focusTargetLabel.value = formatMessage(msg.value.actionEditAria, { name: copiedName });
}

function deleteConnection(connection: DataConnectionListItem, event?: Event): void {
  if (!props.editable || connection.referenced) return;
  rememberTrigger(event);
  const result = store.deleteDataConnection({ connectionId: connection.id });
  if (result.status === "failed") {
    status.value =
      result.domainError?.code === "data-connection-in-use"
        ? msg.value.problemConnectionInUse
        : formatMessage(msg.value.problemCommandFailed, {
            detail: result.domainError?.message ?? result.message,
          });
    return;
  }
  if (connectionForm.value?.connectionId === connection.id) {
    connectionForm.value = null;
  }
  if (tester.value?.connectionId === connection.id) {
    tester.value = null;
  }
  status.value = formatMessage(msg.value.statusDeleted, { name: connection.name });
  const nextConnection = Object.values(store.dataSources.connections)[0];
  focusTargetLabel.value = nextConnection
    ? formatMessage(msg.value.actionEditAria, { name: nextConnection.name })
    : msg.value.newConnection;
}

function authLabel(connection: DataConnectionListItem): string {
  if (connection.authKind === "bearer") return msg.value.authBearer;
  if (connection.authKind === "api-key") return msg.value.authApiKey;
  return msg.value.authNone;
}

function boundObjectsLabel(count: number): string {
  return formatMessage(count === 1 ? msg.value.boundObjectsOne : msg.value.boundObjectsOther, {
    count,
  });
}

function pipeBindingsLabel(count: number): string {
  return formatMessage(count === 1 ? msg.value.dataDisplaysOne : msg.value.dataDisplaysOther, {
    count,
  });
}

function referencedReason(connection: DataConnectionListItem): string {
  if (connection.bindingCount > 0 && connection.pipeBindingCount > 0) {
    return msg.value.deleteReferencedByBothReason;
  }
  if (connection.pipeBindingCount > 0) {
    return msg.value.deleteReferencedByDataDisplaysReason;
  }
  return msg.value.deleteReferencedReason;
}

function endpointLabel(kind: DataDeviceEndpointKind): string {
  return kind === "deviceList" ? msg.value.endpointDeviceList : msg.value.endpointDeviceRealtime;
}

function endpointAria(kind: DataDeviceEndpointKind, name: string): string {
  return formatMessage(
    kind === "deviceList" ? msg.value.endpointDeviceListAria : msg.value.endpointDeviceRealtimeAria,
    { name },
  );
}

function hasEndpoint(connectionId: string, kind: DataDeviceEndpointKind): boolean {
  return Boolean(store.dataSources.connections[connectionId]?.deviceEndpoints?.[kind]);
}
</script>

<template>
  <section ref="panelRef" class="ek-ds-panel" :aria-label="msg.panelLabel">
    <div class="ek-ds-panel-header">
      <h2 class="ek-ds-panel-title">{{ msg.panelLabel }}</h2>
      <span class="ek-ds-panel-count">
        {{
          formatMessage(msg.panelCount, {
            visibleCount: visibleConnections.length,
            totalCount: workspace.totalCount,
          })
        }}
      </span>
    </div>

    <div class="ek-ds-controls">
      <button
        type="button"
        class="ek-ds-btn ek-ds-btn--primary"
        data-ds-new-button
        :disabled="!editable"
        @click="startNewConnection($event)"
      >
        {{ msg.newConnection }}
      </button>

      <label class="ek-ds-field">
        <span class="ek-ds-field-label">{{ msg.searchLabel }}</span>
        <input
          type="search"
          class="ek-ds-input"
          :aria-label="msg.searchLabel"
          :placeholder="msg.searchPlaceholder"
          :value="search"
          @input="search = ($event.target as HTMLInputElement).value"
        />
      </label>
    </div>

    <p v-if="status" class="ek-ds-status-banner" role="status">{{ status }}</p>

    <div v-if="workspace.empty" class="ek-ds-empty">
      <strong>{{ msg.emptyTitle }}</strong>
      <p>{{ msg.emptyDescription }}</p>
    </div>

    <p v-else-if="visibleConnections.length === 0" class="ek-ds-empty">
      {{ msg.noMatches }}
    </p>

    <ul v-else class="ek-ds-list" :aria-label="msg.listLabel">
      <li
        v-for="connection in visibleConnections"
        :key="connection.id"
        class="ek-ds-connection-card"
      >
        <article :aria-label="formatMessage(msg.listRowLabel, { name: connection.name })">
          <header class="ek-ds-connection-header">
            <strong class="ek-ds-connection-name">{{ connection.name }}</strong>
            <span class="ek-ds-badge" :data-tone="connection.referenced ? 'active' : 'neutral'">
              {{ connection.referenced ? msg.referenced : msg.unreferenced }}
            </span>
          </header>

          <code class="ek-ds-code-url">{{ connection.baseUrl }}</code>

          <div class="ek-ds-badges">
            <span class="ek-ds-badge">{{ authLabel(connection) }}</span>
            <span v-if="connection.credentialHeaderName" class="ek-ds-badge">
              {{ formatMessage(msg.authHeader, { name: connection.credentialHeaderName }) }}
            </span>
            <span
              v-if="connection.credentialRef"
              class="ek-ds-badge"
              :class="connection.credentialAvailable ? '' : 'ek-ds-badge--missing'"
              :data-state="connection.credentialAvailable ? 'available' : 'missing'"
            >
              {{
                connection.credentialAvailable
                  ? formatMessage(msg.credentialLabel, {
                      label: connection.credentialLabel ?? connection.credentialRef,
                    })
                  : msg.credentialMissing
              }}
            </span>
            <span class="ek-ds-badge">
              {{ formatMessage(msg.timeoutSeconds, { seconds: connection.timeoutMs / 1000 }) }}
            </span>
            <span v-if="connection.headerCount > 0" class="ek-ds-badge">
              {{ formatMessage(msg.headersCount, { count: connection.headerCount }) }}
            </span>
          </div>

          <div class="ek-ds-usage">
            <span
              >{{ boundObjectsLabel(connection.bindingCount) }} ·
              {{ pipeBindingsLabel(connection.pipeBindingCount) }}</span
            >
            <span v-if="(usage.get(connection.id)?.nodeNames.length ?? 0) > 0">
              {{
                formatMessage(msg.appliedTo, {
                  names: (usage.get(connection.id)?.nodeNames ?? []).join(", "),
                })
              }}
            </span>
            <button
              v-for="link in usage.get(connection.id)?.links"
              :key="JSON.stringify([link.nodeId, link.slot, link.fields])"
              type="button"
              class="text-left break-all underline"
              @click="store.setSelectedNodeIds([link.nodeId])"
            >
              {{
                [link.nodeName, link.nodeId, msg[link.slot], link.deviceId, link.fields]
                  .filter(Boolean)
                  .join(" · ")
              }}
            </button>
          </div>

          <div class="ek-ds-row-actions">
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable"
              :aria-label="formatMessage(msg.actionEditAria, { name: connection.name })"
              @click="startEditConnection(connection.id, $event)"
            >
              {{ msg.actionEdit }}
            </button>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :disabled="!editable"
              :aria-label="formatMessage(msg.actionDuplicateAria, { name: connection.name })"
              @click="duplicateConnection(connection, $event)"
            >
              {{ msg.actionDuplicate }}
            </button>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--danger-outline"
              :aria-label="formatMessage(msg.actionDeleteAria, { name: connection.name })"
              :title="connection.referenced ? referencedReason(connection) : undefined"
              :disabled="!editable || connection.referenced"
              @click="deleteConnection(connection, $event)"
            >
              {{ msg.actionDelete }}
            </button>
          </div>

          <small v-if="connection.referenced" class="ek-ds-hint">
            {{ referencedReason(connection) }}
          </small>

          <div class="ek-ds-row-actions">
            <button
              v-for="kind in DATA_DEVICE_ENDPOINT_KINDS"
              :key="kind"
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              :data-configured="hasEndpoint(connection.id, kind) ? 'true' : 'false'"
              :disabled="!editable"
              :aria-label="endpointAria(kind, connection.name)"
              @click="startTester(connection.id, kind, $event)"
            >
              {{ endpointLabel(kind) }}
            </button>
          </div>
        </article>
      </li>
    </ul>

    <DataConnectionForm
      v-if="connectionForm && editable"
      :key="connectionForm.connectionId ?? 'new-connection'"
      :connection-id="connectionForm.connectionId"
      @close="closeConnectionForm"
      @saved="onConnectionSaved"
    />

    <DataQueryTester
      v-if="tester && editable"
      :key="`${tester.connectionId}:${tester.endpointKind}`"
      :connection-id="tester.connectionId"
      :endpoint-kind="tester.endpointKind"
      @close="closeTester"
    />
  </section>
</template>
