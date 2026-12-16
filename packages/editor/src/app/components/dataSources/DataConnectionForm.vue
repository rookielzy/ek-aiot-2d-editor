<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from "vue";
import {
  DEFAULT_API_KEY_HEADER_NAME,
  DEFAULT_DATA_CONNECTION_TIMEOUT_MS,
  validateDataConnectionDraft,
  type DataConnection,
  type DataConnectionAuth,
  type DataConnectionDraft,
  type DataConnectionField,
  type DataConnectionProblem,
  type DeepReadonly,
} from "@ek-aiot/2d-editor-core";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { formatDataConnectionProblem, formatMessage } from "./dataSourceMessages";
import {
  closeNativeDialog,
  isImeComposingEvent,
  openNativeDialog,
  trapDialogTabKey,
} from "./dialogFocusTrap";

interface ConnectionHeaderDraft {
  id: string;
  name: string;
  value: string;
}

interface ConnectionFormState {
  name: string;
  baseUrl: string;
  authKind: DataConnectionAuth["kind"];
  credentialRef: string;
  apiKeyHeader: string;
  timeoutSeconds: string;
  headers: ConnectionHeaderDraft[];
}

const props = defineProps<{
  connectionId: string | null;
}>();

const emit = defineEmits<{
  close: [];
  saved: [connectionId: string, created: boolean];
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataSources);

const dialogRef = ref<HTMLDialogElement | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);
const baseUrlInput = ref<HTMLInputElement | null>(null);
const timeoutInput = ref<HTMLInputElement | null>(null);
const authSelect = ref<HTMLSelectElement | null>(null);
const credentialSelect = ref<HTMLSelectElement | null>(null);
const apiKeyHeaderInput = ref<HTMLInputElement | null>(null);
const keepEditingButton = ref<HTMLButtonElement | null>(null);

const formId = useId();
const discardDescriptionId = `${formId}-discard-desc`;
const problems = ref<DataConnectionProblem[]>([]);
const discardOpen = ref(false);
let pendingClose: (() => void) | null = null;
let lastFocusedElement: HTMLElement | null = null;
let headerKeyCounter = 0;

function storedConnection(): DeepReadonly<DataConnection> | null {
  if (!props.connectionId) return null;
  const connections = store.dataSources.connections;
  return Object.prototype.hasOwnProperty.call(connections, props.connectionId)
    ? (connections[props.connectionId] ?? null)
    : null;
}

function createFormState(connection: DeepReadonly<DataConnection> | null): ConnectionFormState {
  return {
    name: connection?.name ?? "",
    baseUrl: connection?.baseUrl ?? "",
    authKind: connection?.auth.kind ?? "none",
    credentialRef:
      connection && connection.auth.kind !== "none" ? connection.auth.credentialRef : "",
    apiKeyHeader:
      connection?.auth.kind === "api-key"
        ? connection.auth.headerName
        : DEFAULT_API_KEY_HEADER_NAME,
    timeoutSeconds: String((connection?.timeoutMs ?? DEFAULT_DATA_CONNECTION_TIMEOUT_MS) / 1000),
    headers: Object.entries(connection?.headers ?? {}).map(([name, value]) => ({
      id: `connection-header-${++headerKeyCounter}`,
      name,
      value,
    })),
  };
}

function serializeForm(state: ConnectionFormState): string {
  return JSON.stringify({
    name: state.name,
    baseUrl: state.baseUrl,
    authKind: state.authKind,
    credentialRef: state.credentialRef,
    apiKeyHeader: state.apiKeyHeader,
    timeoutSeconds: state.timeoutSeconds,
    headers: state.headers.map(({ name, value }) => ({ name, value })),
  });
}

const form = ref<ConnectionFormState>(createFormState(storedConnection()));
let baseline = serializeForm(form.value);

const credentials = computed(() => uiRuntime.dataSources?.credentials ?? []);
const stored = computed(() => storedConnection());
const title = computed(() => (stored.value ? msg.value.formEditTitle : msg.value.formNewTitle));
const missingCredentialRef = computed(() => {
  const credentialRef = form.value.credentialRef;
  if (!credentialRef || credentials.value.some((credential) => credential.ref === credentialRef)) {
    return "";
  }
  return credentialRef;
});
const summaryProblems = computed(() =>
  problems.value.filter((problem) => problem.field === "connection" || problem.field === "headers"),
);

onMounted(() => {
  openNativeDialog(dialogRef.value);
  void nextTick(() => nameInput.value?.focus());
});

onBeforeUnmount(() => {
  closeNativeDialog(dialogRef.value);
});

function onFocusIn(event: FocusEvent): void {
  if (discardOpen.value) return;
  const target = event.target;
  if (target instanceof HTMLElement && !target.hasAttribute("data-dialog-dismiss")) {
    lastFocusedElement = target;
  }
}

function setName(event: Event): void {
  form.value = { ...form.value, name: (event.target as HTMLInputElement).value };
}

function setField(
  field: "baseUrl" | "credentialRef" | "apiKeyHeader" | "timeoutSeconds",
  event: Event,
): void {
  form.value = {
    ...form.value,
    [field]: (event.target as HTMLInputElement | HTMLSelectElement).value,
  };
}

function changeAuth(event: Event): void {
  form.value = {
    ...form.value,
    authKind: (event.target as HTMLSelectElement).value as DataConnectionAuth["kind"],
  };
}

function addHeader(): void {
  form.value = {
    ...form.value,
    headers: [
      ...form.value.headers,
      { id: `connection-header-${++headerKeyCounter}`, name: "", value: "" },
    ],
  };
}

function updateHeader(id: string, field: "name" | "value", event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  form.value = {
    ...form.value,
    headers: form.value.headers.map((header) =>
      header.id === id ? { ...header, [field]: value } : header,
    ),
  };
}

function removeHeader(id: string): void {
  form.value = {
    ...form.value,
    headers: form.value.headers.filter((header) => header.id !== id),
  };
}

function fieldProblems(field: DataConnectionField): DataConnectionProblem[] {
  return problems.value.filter((problem) => problem.field === field);
}

function fieldMessage(field: DataConnectionField): string {
  return fieldProblems(field)
    .map((problem) => formatDataConnectionProblem(msg.value, problem))
    .join(" ");
}

function errorId(field: DataConnectionField): string {
  return `${formId}-${field}-error`;
}

function describedBy(field: DataConnectionField): string | undefined {
  return fieldProblems(field).length > 0 ? errorId(field) : undefined;
}

function focusFirstInvalidField(nextProblems: readonly DataConnectionProblem[]): void {
  const fields = new Set(nextProblems.map((problem) => problem.field));
  if (fields.has("name")) {
    nameInput.value?.focus();
    return;
  }
  if (fields.has("baseUrl")) {
    baseUrlInput.value?.focus();
    return;
  }
  if (fields.has("timeoutMs")) {
    timeoutInput.value?.focus();
    return;
  }
  if (fields.has("auth")) {
    if (form.value.authKind !== "none" && !form.value.credentialRef.trim()) {
      credentialSelect.value?.focus();
    } else if (form.value.authKind === "api-key" && apiKeyHeaderInput.value) {
      apiKeyHeaderInput.value.focus();
    } else {
      authSelect.value?.focus();
    }
    return;
  }
  if (fields.has("headers")) {
    const firstHeaderInput =
      dialogRef.value?.querySelector<HTMLInputElement>(".ek-ds-header-row input");
    (firstHeaderInput ?? nameInput.value)?.focus();
    return;
  }
  nameInput.value?.focus();
}

function buildDraft(): DataConnectionDraft {
  const auth: DataConnectionAuth =
    form.value.authKind === "none"
      ? { kind: "none" }
      : form.value.authKind === "bearer"
        ? { kind: "bearer", credentialRef: form.value.credentialRef }
        : {
            kind: "api-key",
            credentialRef: form.value.credentialRef,
            headerName: form.value.apiKeyHeader,
          };
  const headers: Record<string, string> = {};
  for (const header of form.value.headers) {
    if (!header.name && !header.value) {
      continue;
    }
    Object.defineProperty(headers, header.name, {
      value: header.value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  const rawSeconds = form.value.timeoutSeconds.trim();
  const parsedSeconds = rawSeconds.length > 0 ? Number(rawSeconds) : Number.NaN;
  const timeoutMs = Number.isFinite(parsedSeconds) ? Math.round(parsedSeconds * 1000) : Number.NaN;
  return {
    name: form.value.name,
    baseUrl: form.value.baseUrl,
    auth,
    headers,
    timeoutMs,
  };
}

function hasDuplicateHeaderNames(): boolean {
  const seen = new Set<string>();
  for (const header of form.value.headers) {
    if (!header.name && !header.value) {
      continue;
    }
    const normalized = header.name.trim().toLowerCase();
    if (!normalized) {
      continue;
    }
    if (seen.has(normalized)) {
      return true;
    }
    seen.add(normalized);
  }
  return false;
}

function save(): void {
  problems.value = [];
  const draft = buildDraft();
  const validation = validateDataConnectionDraft({ dataSources: store.dataSources }, draft, {
    connectionId: props.connectionId,
  });
  const duplicateHeaders = hasDuplicateHeaderNames();
  if (!validation.ok || !validation.value || duplicateHeaders) {
    const nextProblems: DataConnectionProblem[] = [...validation.problems];
    if (duplicateHeaders && !nextProblems.some((problem) => problem.field === "headers")) {
      nextProblems.push({
        field: "headers",
        code: "headers-invalid",
        message: "Duplicate header name.",
      });
    }
    problems.value = nextProblems;
    void nextTick(() => focusFirstInvalidField(nextProblems));
    return;
  }

  if (props.connectionId !== null) {
    const result = store.updateDataConnection({
      connectionId: props.connectionId,
      connection: validation.value,
    });
    if (result.status === "failed") {
      problems.value = [
        {
          field: "connection",
          code: "command-failed",
          message: result.domainError?.message ?? result.message,
        },
      ];
      return;
    }
    baseline = serializeForm(form.value);
    emit("saved", props.connectionId, false);
    return;
  }

  const result = store.createDataConnection({ connection: validation.value });
  if (result.status === "failed") {
    problems.value = [
      {
        field: "connection",
        code: "command-failed",
        message: result.domainError?.message ?? result.message,
      },
    ];
    return;
  }
  const createdId = result.status === "changed" && result.output ? result.output.connectionId : "";
  baseline = serializeForm(form.value);
  emit("saved", createdId, true);
}

function isDirty(): boolean {
  return serializeForm(form.value) !== baseline;
}

function requestClose(action: () => void = () => emit("close")): void {
  if (isDirty()) {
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
        : nameInput.value;
    target?.focus();
  });
}

function discardChanges(): void {
  const action = pendingClose ?? (() => emit("close"));
  pendingClose = null;
  discardOpen.value = false;
  baseline = serializeForm(form.value);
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
  isDirty,
  focusPrimary: () => nameInput.value?.focus(),
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="ek-ds-dialog ek-ds-connection-dialog"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @cancel.prevent="cancelDialog"
    @keydown.capture="onKeyDown"
    @focusin="onFocusIn"
  >
    <div class="ek-ds-dialog-scroll">
      <div :inert="discardOpen ? true : undefined">
        <form class="ek-ds-form" :aria-label="title" novalidate @submit.prevent="save">
          <header class="ek-ds-dialog-header">
            <h4 class="ek-ds-dialog-title">{{ title }}</h4>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--ghost ek-ds-btn--icon"
              data-dialog-dismiss
              :aria-label="msg.formCancel"
              @click="requestClose()"
            >
              ×
            </button>
          </header>

          <fieldset class="ek-ds-section">
            <legend class="ek-ds-section-legend">{{ msg.formSectionConnection }}</legend>

            <label class="ek-ds-field">
              <span class="ek-ds-field-label">{{ msg.formName }}</span>
              <input
                ref="nameInput"
                type="text"
                class="ek-ds-input"
                :aria-label="msg.formName"
                :aria-invalid="fieldProblems('name').length > 0 ? 'true' : undefined"
                :aria-describedby="describedBy('name')"
                :value="form.name"
                @input="setName"
              />
            </label>
            <small
              v-if="fieldMessage('name')"
              :id="errorId('name')"
              class="ek-ds-field-error"
              role="alert"
            >
              {{ fieldMessage("name") }}
            </small>

            <label class="ek-ds-field">
              <span class="ek-ds-field-label">{{ msg.formBaseUrl }}</span>
              <input
                ref="baseUrlInput"
                type="text"
                class="ek-ds-input"
                :aria-label="msg.formBaseUrl"
                :placeholder="msg.formBaseUrlHint"
                :aria-invalid="fieldProblems('baseUrl').length > 0 ? 'true' : undefined"
                :aria-describedby="describedBy('baseUrl')"
                :value="form.baseUrl"
                @input="setField('baseUrl', $event)"
              />
              <span class="ek-ds-hint">{{ msg.formBaseUrlHint }}</span>
            </label>
            <small
              v-if="fieldMessage('baseUrl')"
              :id="errorId('baseUrl')"
              class="ek-ds-field-error"
              role="alert"
            >
              {{ fieldMessage("baseUrl") }}
            </small>

            <label class="ek-ds-field">
              <span class="ek-ds-field-label">{{ msg.formTimeout }}</span>
              <input
                ref="timeoutInput"
                type="number"
                min="0.1"
                step="0.1"
                inputmode="decimal"
                class="ek-ds-input"
                :aria-label="msg.formTimeout"
                :aria-invalid="fieldProblems('timeoutMs').length > 0 ? 'true' : undefined"
                :aria-describedby="describedBy('timeoutMs')"
                :value="form.timeoutSeconds"
                @input="setField('timeoutSeconds', $event)"
              />
            </label>
            <small
              v-if="fieldMessage('timeoutMs')"
              :id="errorId('timeoutMs')"
              class="ek-ds-field-error"
              role="alert"
            >
              {{ fieldMessage("timeoutMs") }}
            </small>
          </fieldset>

          <fieldset class="ek-ds-section">
            <legend class="ek-ds-section-legend">{{ msg.formSectionAuthentication }}</legend>

            <label class="ek-ds-field">
              <span class="ek-ds-field-label">{{ msg.formAuth }}</span>
              <select
                ref="authSelect"
                class="ek-ds-select"
                :aria-label="msg.formAuth"
                :aria-invalid="fieldProblems('auth').length > 0 ? 'true' : undefined"
                :aria-describedby="describedBy('auth')"
                :value="form.authKind"
                @change="changeAuth"
              >
                <option value="none">{{ msg.authNone }}</option>
                <option value="bearer">{{ msg.authBearer }}</option>
                <option value="api-key">{{ msg.authApiKey }}</option>
              </select>
            </label>

            <template v-if="form.authKind !== 'none'">
              <label class="ek-ds-field">
                <span class="ek-ds-field-label">{{ msg.formCredential }}</span>
                <select
                  ref="credentialSelect"
                  class="ek-ds-select"
                  :aria-label="msg.formCredential"
                  :value="form.credentialRef"
                  @change="setField('credentialRef', $event)"
                >
                  <option value="">{{ msg.formCredentialPlaceholder }}</option>
                  <option
                    v-for="credential in credentials"
                    :key="credential.ref"
                    :value="credential.ref"
                  >
                    {{
                      credential.available
                        ? credential.label
                        : formatMessage(msg.formCredentialUnavailable, { label: credential.label })
                    }}
                  </option>
                  <option v-if="missingCredentialRef" :value="missingCredentialRef">
                    {{ formatMessage(msg.formCredentialMissing, { ref: missingCredentialRef }) }}
                  </option>
                </select>
              </label>

              <p
                v-if="missingCredentialRef"
                class="ek-ds-badge ek-ds-badge--missing"
                data-state="missing"
              >
                {{ formatMessage(msg.formCredentialMissing, { ref: missingCredentialRef }) }}
              </p>

              <p v-if="credentials.length === 0" class="ek-ds-hint">
                {{ msg.formCredentialEmpty }}
              </p>

              <label v-if="form.authKind === 'api-key'" class="ek-ds-field">
                <span class="ek-ds-field-label">{{ msg.formApiKeyHeader }}</span>
                <input
                  ref="apiKeyHeaderInput"
                  type="text"
                  class="ek-ds-input"
                  :aria-label="msg.formApiKeyHeader"
                  :placeholder="msg.formApiKeyHeaderHint"
                  :value="form.apiKeyHeader"
                  @input="setField('apiKeyHeader', $event)"
                />
                <span class="ek-ds-hint">{{ msg.formApiKeyHeaderHint }}</span>
              </label>
            </template>

            <small
              v-if="fieldMessage('auth')"
              :id="errorId('auth')"
              class="ek-ds-field-error"
              role="alert"
            >
              {{ fieldMessage("auth") }}
            </small>
          </fieldset>

          <fieldset class="ek-ds-section">
            <legend class="ek-ds-section-legend">{{ msg.formSectionHeaders }}</legend>
            <p class="ek-ds-hint">{{ msg.formHeadersHint }}</p>
            <p v-if="form.headers.length === 0" class="ek-ds-hint">{{ msg.formHeadersEmpty }}</p>
            <div v-for="(header, index) in form.headers" :key="header.id" class="ek-ds-header-row">
              <input
                type="text"
                class="ek-ds-input"
                :aria-label="`${msg.formHeaderName} ${index + 1}`"
                :placeholder="msg.formHeaderName"
                :value="header.name"
                @input="updateHeader(header.id, 'name', $event)"
              />
              <input
                type="text"
                class="ek-ds-input"
                :aria-label="`${msg.formHeaderValue} ${index + 1}`"
                :placeholder="msg.formHeaderValue"
                :value="header.value"
                @input="updateHeader(header.id, 'value', $event)"
              />
              <button
                type="button"
                class="ek-ds-btn ek-ds-btn--ghost"
                :aria-label="formatMessage(msg.formHeadersRemoveAria, { index: index + 1 })"
                @click="removeHeader(header.id)"
              >
                {{ msg.formHeadersRemove }}
              </button>
            </div>
            <div>
              <button type="button" class="ek-ds-btn ek-ds-btn--secondary" @click="addHeader">
                {{ msg.formHeadersAdd }}
              </button>
            </div>
          </fieldset>

          <div
            v-if="summaryProblems.length > 0"
            class="ek-ds-problems"
            role="alert"
            :aria-label="msg.formProblems"
          >
            <strong>{{ msg.formProblems }}</strong>
            <ul>
              <li v-for="(problem, index) in summaryProblems" :key="`${problem.code}-${index}`">
                {{ formatDataConnectionProblem(msg, problem) }}
              </li>
            </ul>
          </div>

          <div class="ek-ds-dialog-actions">
            <button type="submit" class="ek-ds-btn ek-ds-btn--primary">
              {{ msg.formSave }}
            </button>
            <button
              type="button"
              class="ek-ds-btn ek-ds-btn--secondary"
              data-dialog-dismiss
              @click="requestClose()"
            >
              {{ msg.formCancel }}
            </button>
          </div>
        </form>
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
        <p :id="discardDescriptionId">{{ msg.formDiscardDescription }}</p>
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
