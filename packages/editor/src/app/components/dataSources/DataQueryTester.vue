<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from "vue";
import {
  buildDataQueryRequest,
  collectQueryOverrides,
  createQueryParameterForm,
  queryParameterFormsFromDrafts,
  toQueryParameterDrafts,
  validateDataDeviceEndpointRequest,
  type DataDeviceEndpointKind,
  type DataParameterType,
  type DataParameterValue,
  type DataQueryMethod,
  type DataQueryRunState,
  type QueryParameterForm,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import DataQueryParameterRow from "./DataQueryParameterRow.vue";
import {
  extractObservedBindingValuesFromRealtime,
  formatDataQueryProblem,
  formatDataQueryRunStatus,
  formatMessage,
} from "./dataSourceMessages";
import {
  closeNativeDialog,
  isImeComposingEvent,
  openNativeDialog,
  trapDialogTabKey,
} from "./dialogFocusTrap";

const props = defineProps<{
  connectionId: string;
  endpointKind: DataDeviceEndpointKind;
}>();

const emit = defineEmits<{
  close: [];
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataSources);

const dialogRef = ref<HTMLDialogElement | null>(null);
const pathInput = ref<HTMLInputElement | null>(null);
const keepEditingButton = ref<HTMLButtonElement | null>(null);
const formId = useId();
const discardDescriptionId = `${formId}-discard-desc`;

const service = computed(() => uiRuntime.dataSources?.service ?? null);
const serviceState = computed(() => uiRuntime.dataSources?.state ?? null);

const connection = computed(() => {
  const connections = store.dataSources.connections;
  return Object.prototype.hasOwnProperty.call(connections, props.connectionId)
    ? (connections[props.connectionId] ?? null)
    : null;
});

const initialEndpoint = connection.value?.deviceEndpoints?.[props.endpointKind];
const method = ref<DataQueryMethod>(initialEndpoint?.method ?? "GET");
const readOnly = ref(initialEndpoint?.readOnly ?? true);
const path = ref(initialEndpoint?.path ?? "");
const parameters = ref<QueryParameterForm[]>(
  queryParameterFormsFromDrafts(initialEndpoint?.parameters ?? []),
);

const serializedDraft = computed(() =>
  JSON.stringify({
    method: method.value,
    readOnly: readOnly.value,
    path: path.value,
    parameters: parameters.value,
  }),
);
const baseline = ref(serializedDraft.value);
const dirty = computed(() => serializedDraft.value !== baseline.value);
const saveResult = ref<{ ok: boolean; message: string } | null>(null);
const discardOpen = ref(false);
let pendingClose: (() => void) | null = null;
let lastFocusedElement: HTMLElement | null = null;

const endpointLabel = computed(() =>
  props.endpointKind === "deviceList"
    ? msg.value.endpointDeviceList
    : msg.value.endpointDeviceRealtime,
);
const endpointTitle = computed(() =>
  formatMessage(
    props.endpointKind === "deviceList"
      ? msg.value.endpointDeviceListAria
      : msg.value.endpointDeviceRealtimeAria,
    { name: connection.value?.name ?? "" },
  ),
);

const run = computed<DataQueryRunState | null>(() => {
  const currentRun = serviceState.value?.run ?? null;
  return currentRun?.connectionId === props.connectionId ? currentRun : null;
});
const running = computed(() => run.value?.status === "running");

const requestDraft = computed(() => ({
  connectionId: props.connectionId,
  method: method.value,
  readOnly: readOnly.value,
  path: path.value,
  parameters: toQueryParameterDrafts(parameters.value),
}));

const preview = computed(() =>
  buildDataQueryRequest({ dataSources: store.dataSources }, requestDraft.value, {
    overrides: collectQueryOverrides(parameters.value),
  }),
);

watch(connection, (nextConnection) => {
  if (!nextConnection) {
    emit("close");
  }
});

onMounted(async () => {
  openNativeDialog(dialogRef.value);
  service.value?.invalidateQueryRuns();
  await nextTick();
  pathInput.value?.focus();
});

onBeforeUnmount(() => {
  service.value?.invalidateQueryRuns();
  closeNativeDialog(dialogRef.value);
});

function onFocusIn(event: FocusEvent): void {
  if (discardOpen.value) return;
  const target = event.target;
  if (target instanceof HTMLElement && !target.hasAttribute("data-dialog-dismiss")) {
    lastFocusedElement = target;
  }
}

function invalidateRuns(): void {
  service.value?.invalidateQueryRuns();
  saveResult.value = null;
}

function changeMethod(event: Event): void {
  const next = (event.target as HTMLSelectElement).value as DataQueryMethod;
  invalidateRuns();
  method.value = next;
  readOnly.value = next === "GET";
  if (next === "GET") {
    parameters.value = parameters.value.map((parameter) =>
      parameter.location === "body" ? { ...parameter, location: "auto" } : parameter,
    );
  }
}

function changeReadOnly(event: Event): void {
  invalidateRuns();
  readOnly.value = (event.target as HTMLInputElement).checked;
}

function changePath(event: Event): void {
  invalidateRuns();
  path.value = (event.target as HTMLInputElement).value;
}

function addParameter(): void {
  invalidateRuns();
  parameters.value = [...parameters.value, createQueryParameterForm()];
}

function updateParameter(id: string, patch: Partial<QueryParameterForm>): void {
  invalidateRuns();
  parameters.value = parameters.value.map((parameter) =>
    parameter.id === id ? { ...parameter, ...patch } : parameter,
  );
}

function removeParameter(id: string): void {
  invalidateRuns();
  parameters.value = parameters.value.filter((parameter) => parameter.id !== id);
}

function changeParameterType(id: string, type: DataParameterType): void {
  const initialText = type === "boolean" ? "false" : "";
  updateParameter(id, { type, defaultText: initialText, overrideText: initialText });
}

async function runRequest(): Promise<void> {
  const currentService = service.value;
  if (!currentService || running.value) {
    return;
  }
  if (!preview.value.ok && preview.value.problems.some((problem) => problem.field === "path")) {
    pathInput.value?.focus();
  }
  currentService.invalidateQueryRuns();
  const handle = currentService.executeQueryDraft(requestDraft.value, {
    overrides: collectQueryOverrides(parameters.value),
    deviceEndpoint: props.endpointKind,
  });
  const result = await handle.result;
  if (result.status === "success" && result.current && props.endpointKind === "deviceRealtime") {
    const observed = extractObservedBindingValuesFromRealtime(result.response?.json);
    if (Object.keys(observed).length > 0) {
      uiRuntime.dataSources?.publishObservedBindingValues(observed);
    }
  }
}

function saveEndpoint(): void {
  const currentConnection = connection.value;
  if (!currentConnection) {
    saveResult.value = { ok: false, message: msg.value.problemConnectionNotFound };
    return;
  }
  const endpointPayload = {
    method: method.value,
    readOnly: readOnly.value,
    path: path.value,
    parameters: toQueryParameterDrafts(parameters.value),
  };
  const validation = validateDataDeviceEndpointRequest(endpointPayload, currentConnection);
  if (!validation.ok) {
    saveResult.value = {
      ok: false,
      message: formatMessage(msg.value.problemEndpointInvalid, { detail: validation.message }),
    };
    return;
  }
  const result = store.saveDataDeviceEndpoint({
    connectionId: props.connectionId,
    kind: props.endpointKind,
    request: validation.value,
  });
  if (result.status === "failed") {
    saveResult.value = {
      ok: false,
      message: formatMessage(msg.value.problemCommandFailed, {
        detail: result.domainError?.message ?? result.message,
      }),
    };
    return;
  }
  baseline.value = serializedDraft.value;
  saveResult.value = { ok: true, message: msg.value.endpointSaved };
}

function cancelRun(): void {
  if (run.value && service.value) {
    service.value.cancelQueryRun(run.value.id);
  }
}

function formatRecord(values: Readonly<Record<string, DataParameterValue | string>> | undefined) {
  return JSON.stringify(values ?? {}, null, 2);
}

function requestClose(action: () => void = () => emit("close")): void {
  if (dirty.value) {
    pendingClose = action;
    discardOpen.value = true;
    void nextTick(() => keepEditingButton.value?.focus());
    return;
  }
  action();
}

function keepEditing(): void {
  pendingClose = null;
  discardOpen.value = false;
  void nextTick(() => {
    const target =
      lastFocusedElement && dialogRef.value?.contains(lastFocusedElement)
        ? lastFocusedElement
        : pathInput.value;
    target?.focus();
  });
}

function discardChanges(): void {
  const action = pendingClose ?? (() => emit("close"));
  pendingClose = null;
  discardOpen.value = false;
  baseline.value = serializedDraft.value;
  action();
}

function cancelDialog(): void {
  if (discardOpen.value) {
    keepEditing();
    return;
  }
  requestClose();
}

function onKeyDown(event: KeyboardEvent): void {
  event.stopPropagation();
  if (isImeComposingEvent(event)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    cancelDialog();
    return;
  }
  if (event.key === "Tab" && dialogRef.value) {
    trapDialogTabKey(dialogRef.value, event);
  }
}

defineExpose({
  isDirty: () => dirty.value,
  focusPrimary: () => pathInput.value?.focus(),
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="ek-ds-dialog ek-ds-request-dialog"
    role="dialog"
    aria-modal="true"
    :aria-label="endpointLabel"
    @keydown.capture="onKeyDown"
    @cancel.prevent="cancelDialog"
    @focusin="onFocusIn"
  >
    <div class="ek-ds-dialog-scroll">
      <div class="ek-ds-tester-body" :inert="discardOpen ? true : undefined">
        <header class="ek-ds-dialog-header">
          <h3 class="ek-ds-dialog-title">{{ endpointTitle }}</h3>
          <button
            type="button"
            class="ek-ds-btn ek-ds-btn--secondary"
            data-dialog-dismiss
            @click="requestClose()"
          >
            {{ msg.requestClose }}
          </button>
        </header>

        <section class="ek-ds-section" :aria-label="msg.requestConnectionSection">
          <h4 class="ek-ds-section-legend">{{ msg.requestConnectionSection }}</h4>
          <code class="ek-ds-code-url">{{ connection?.baseUrl ?? "" }}</code>
          <p class="ek-ds-hint">{{ msg.requestSessionOnly }}</p>
          <p v-if="!service" class="ek-ds-notice ek-ds-notice--error" role="alert">
            {{ msg.requestUnavailable }}
          </p>
          <p
            v-else-if="!serviceState?.executorAvailable"
            class="ek-ds-notice ek-ds-notice--warning"
            role="status"
          >
            {{ msg.requestExecutorMissing }}
          </p>
        </section>

        <form
          class="ek-ds-section ek-ds-form"
          :aria-label="msg.requestSectionRequest"
          novalidate
          @submit.prevent="runRequest"
        >
          <h4 class="ek-ds-section-legend">{{ msg.requestSectionRequest }}</h4>

          <label class="ek-ds-field">
            <span class="ek-ds-field-label">{{ msg.requestMethod }}</span>
            <select
              class="ek-ds-select"
              :aria-label="msg.requestMethod"
              :value="method"
              @change="changeMethod"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </label>

          <template v-if="method === 'POST'">
            <label class="ek-ds-check">
              <input
                type="checkbox"
                :aria-label="msg.requestReadOnlyConfirm"
                :checked="readOnly"
                @change="changeReadOnly"
              />
              <span>{{ msg.requestReadOnlyConfirm }}</span>
            </label>
            <p class="ek-ds-hint">{{ msg.requestPostManualHint }}</p>
          </template>

          <label class="ek-ds-field">
            <span class="ek-ds-field-label">{{ msg.requestPath }}</span>
            <input
              ref="pathInput"
              type="text"
              class="ek-ds-input"
              :aria-label="msg.requestPath"
              :placeholder="msg.requestPathPlaceholder"
              :value="path"
              @input="changePath"
            />
          </label>

          <div class="ek-ds-preview">
            <span class="ek-ds-field-label">{{ msg.requestPreview }}</span>
            <small v-if="!preview.ok" class="ek-ds-hint">{{ msg.requestPreviewPending }}</small>
            <template v-else>
              <div class="ek-ds-preview-line">
                <span class="ek-ds-method-badge" :data-method="preview.summary.method">
                  {{ preview.summary.method }}
                </span>
                <code class="ek-ds-code-url">{{ preview.summary.url }}</code>
              </div>
              <pre
                v-if="preview.summary.body !== null"
                class="ek-ds-payload"
                :aria-label="msg.requestBodyPreview"
                >{{ JSON.stringify(preview.summary.body, null, 2) }}</pre
              >
            </template>
          </div>

          <fieldset class="ek-ds-subsection">
            <legend class="ek-ds-section-legend">{{ msg.requestParameters }}</legend>
            <small v-if="parameters.length === 0" class="ek-ds-hint">
              {{ msg.requestParametersEmpty }}
            </small>
            <DataQueryParameterRow
              v-for="(parameter, index) in parameters"
              :key="parameter.id"
              :parameter="parameter"
              :index="index + 1"
              :method="method"
              @patch="updateParameter(parameter.id, $event)"
              @change-type="changeParameterType(parameter.id, $event)"
              @remove="removeParameter(parameter.id)"
            />
            <div>
              <button type="button" class="ek-ds-btn ek-ds-btn--secondary" @click="addParameter">
                {{ msg.requestParametersAdd }}
              </button>
            </div>
          </fieldset>

          <div class="ek-ds-dialog-actions">
            <button type="button" class="ek-ds-btn ek-ds-btn--secondary" @click="saveEndpoint">
              {{ msg.endpointSave }}
            </button>
            <button
              type="submit"
              class="ek-ds-btn ek-ds-btn--primary"
              :disabled="!service || running"
            >
              {{ running ? msg.requestRunning : msg.requestRun }}
            </button>
            <button
              v-if="running"
              type="button"
              class="ek-ds-btn ek-ds-btn--danger"
              @click="cancelRun"
            >
              {{ msg.requestCancel }}
            </button>
          </div>

          <p
            v-if="saveResult"
            :class="saveResult.ok ? 'ek-ds-status-banner' : 'ek-ds-notice ek-ds-notice--error'"
            :role="saveResult.ok ? 'status' : 'alert'"
          >
            {{ saveResult.message }}
          </p>
        </form>

        <section
          class="ek-ds-section ek-ds-result"
          :aria-label="msg.requestResultSection"
          :data-status="run?.status ?? 'idle'"
          :data-config-revision="run?.configRevision"
        >
          <header class="ek-ds-result-header">
            <h4 class="ek-ds-section-legend">{{ msg.requestResultSection }}</h4>
            <div v-if="run" class="ek-ds-result-meta">
              <span class="ek-ds-badge" :data-status="run.status">
                {{ formatDataQueryRunStatus(msg, run.status) }}
              </span>
              <span v-if="run.elapsedMs !== null" class="ek-ds-badge">
                {{
                  formatMessage(msg.requestResponseDurationValue, { milliseconds: run.elapsedMs })
                }}
              </span>
              <span class="ek-ds-badge">
                {{ formatMessage(msg.requestResultRevision, { revision: run.configRevision }) }}
              </span>
              <span class="ek-ds-badge">{{ msg.requestSessionOnly }}</span>
              <span v-if="run.recordCount !== undefined" class="ek-ds-badge">
                {{ formatMessage(msg.endpointRecordCount, { count: run.recordCount }) }}
              </span>
            </div>
          </header>

          <p v-if="!run" class="ek-ds-hint">{{ msg.requestNoResult }}</p>

          <template v-else>
            <div
              v-if="run.problems.length > 0"
              class="ek-ds-problems"
              role="alert"
              :aria-label="msg.requestProblems"
            >
              <strong>{{ msg.requestProblems }}</strong>
              <ul>
                <li v-for="(problem, index) in run.problems" :key="`${problem.code}-${index}`">
                  {{ formatDataQueryProblem(msg, problem) }}
                </li>
              </ul>
            </div>

            <div v-if="run.request" class="ek-ds-summary-block">
              <h5 class="ek-ds-subsection-title">{{ msg.requestSummary }}</h5>
              <dl class="ek-ds-facts">
                <div>
                  <dt>{{ msg.requestSummaryMethod }}</dt>
                  <dd>{{ run.request.method }}</dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryUrl }}</dt>
                  <dd>
                    <code class="ek-ds-code-url">{{ run.request.url }}</code>
                  </dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryParameters }}</dt>
                  <dd>
                    <pre class="ek-ds-payload ek-ds-payload--compact">{{
                      formatRecord(run.request.parameters)
                    }}</pre>
                  </dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryHeaders }}</dt>
                  <dd>
                    <pre class="ek-ds-payload ek-ds-payload--compact">{{
                      formatRecord(run.request.headers)
                    }}</pre>
                  </dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryBody }}</dt>
                  <dd>
                    <template v-if="run.request.body === null">
                      {{ msg.requestSummaryNone }}
                    </template>
                    <pre v-else class="ek-ds-payload ek-ds-payload--compact">{{
                      JSON.stringify(run.request.body, null, 2)
                    }}</pre>
                  </dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryCredential }}</dt>
                  <dd>{{ run.request.credentialRef ?? msg.requestSummaryNone }}</dd>
                </div>
                <div>
                  <dt>{{ msg.requestSummaryTimeout }}</dt>
                  <dd>
                    {{
                      formatMessage(msg.requestSummaryTimeoutValue, {
                        milliseconds: run.request.timeoutMs,
                      })
                    }}
                  </dd>
                </div>
              </dl>
            </div>

            <div v-if="run.response" class="ek-ds-response-block">
              <h5 class="ek-ds-subsection-title">{{ msg.requestResponse }}</h5>
              <dl class="ek-ds-facts">
                <div>
                  <dt>{{ msg.requestResponseStatus }}</dt>
                  <dd>{{ run.response.status }}</dd>
                </div>
                <div>
                  <dt>{{ msg.requestResponseContentType }}</dt>
                  <dd>{{ run.response.contentType ?? msg.requestSummaryNone }}</dd>
                </div>
              </dl>
              <p v-if="run.response.bodyKind === 'empty'" class="ek-ds-hint">
                {{ msg.requestResponseEmpty }}
              </p>
              <template v-else>
                <h6 class="ek-ds-payload-label">{{ msg.requestResponseRaw }}</h6>
                <pre class="ek-ds-payload" :aria-label="msg.requestResponseRawLabel">{{
                  run.response.bodyText
                }}</pre>
              </template>
              <template v-if="run.response.bodyKind === 'json'">
                <h6 class="ek-ds-payload-label">{{ msg.requestResponseJson }}</h6>
                <pre class="ek-ds-payload" :aria-label="msg.requestResponseJsonLabel">{{
                  JSON.stringify(run.response.json, null, 2)
                }}</pre>
              </template>
            </div>
          </template>
        </section>
      </div>

      <div
        v-if="discardOpen"
        class="ek-ds-discard"
        role="alertdialog"
        aria-modal="true"
        :aria-label="msg.formDiscardTitle"
        :aria-describedby="discardDescriptionId"
      >
        <strong>{{ msg.formDiscardTitle }}</strong>
        <p :id="discardDescriptionId">{{ msg.requestDiscardDescription }}</p>
        <div class="ek-ds-discard-actions">
          <button
            ref="keepEditingButton"
            type="button"
            class="ek-ds-btn ek-ds-btn--secondary"
            @click="keepEditing"
          >
            {{ msg.formDiscardKeep }}
          </button>
          <button type="button" class="ek-ds-btn ek-ds-btn--danger" @click="discardChanges">
            {{ msg.formDiscardConfirm }}
          </button>
        </div>
      </div>
    </div>
  </dialog>
</template>
