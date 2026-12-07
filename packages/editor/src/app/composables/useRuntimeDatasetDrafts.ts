import { createUuid } from "@ek-aiot/uuid";
import {
  computed,
  getCurrentInstance,
  onScopeDispose,
  reactive,
  ref,
  watch,
  type ComputedRef,
} from "vue";
import type { DeepReadonly } from "@ek-aiot/2d-editor-core";

import type {
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMethod,
} from "../../types/schema";
import { RuntimeHttpDatasetMethod as RuntimeHttpDatasetMethodValue } from "../../types/schema";
import { parseFiniteNumber } from "../../utils/numberInput";
import type {
  ControlDraftCommitResult,
  ControlDraftToken,
} from "../../stores/editor/controlDraftCoordinator";
import { useEditorScopedOwner, useEditorScopedStore } from "../../stores/editorStoreContext";
import { getEditorStoreRuntime } from "../../stores/editorStoreRuntime";

export type RuntimeDatasetEntryTarget = "query" | "headers";
export type RuntimeDatasetDraftField =
  | "name"
  | "method"
  | "url"
  | "bodyJson"
  | "includeRequiredKeys"
  | "requiredKeysParamName"
  | "intervalMs"
  | "timeoutMs"
  | "mappingMode"
  | "objectPath"
  | "arrayPath"
  | "keyField"
  | "valueField";
export type RuntimeDatasetDraftEntryField = "key" | "value" | "enabled";

export interface RuntimeDatasetDraftEntry {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface RuntimeDatasetDraft {
  id: string;
  name: string;
  enabled: boolean;
  method: RuntimeHttpDatasetMethod;
  url: string;
  query: RuntimeDatasetDraftEntry[];
  headers: RuntimeDatasetDraftEntry[];
  bodyJson: string;
  includeRequiredKeys: boolean;
  requiredKeysParamName: string;
  intervalMs: string;
  timeoutMs: string;
  mappingMode: RuntimeHttpDatasetMapping["mode"];
  objectPath: string;
  arrayPath: string;
  keyField: string;
  valueField: string;
}

type RuntimeDatasetActionResult = ControlDraftCommitResult;
type RuntimeDatasetIdActionResult<TOutput> = RuntimeDatasetActionResult & {
  readonly output?: TOutput;
};
type ReadonlyRuntimeHttpDataset = DeepReadonly<RuntimeHttpDataset>;

function formatPositiveNumber(value: number): string {
  return Number.isFinite(value) ? String(Math.max(1, Math.trunc(value))) : "";
}

function parsePositiveInteger(raw: string, fallback: number): number {
  const value = parseFiniteNumber(raw);
  if (value === null) return fallback;
  return Math.max(1, Math.trunc(value));
}

function createDraftEntry(entry: Readonly<RuntimeHttpDatasetEntry>): RuntimeDatasetDraftEntry {
  return {
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  };
}

function createDraft(dataset: ReadonlyRuntimeHttpDataset): RuntimeDatasetDraft {
  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    method: dataset.request.method,
    url: dataset.request.url,
    query: dataset.request.query.map((entry) => createDraftEntry(entry)),
    headers: dataset.request.headers.map((entry) => createDraftEntry(entry)),
    bodyJson: dataset.request.bodyJson ?? "",
    includeRequiredKeys: dataset.request.includeRequiredKeys,
    requiredKeysParamName: dataset.request.requiredKeysParamName,
    intervalMs: formatPositiveNumber(dataset.request.intervalMs),
    timeoutMs: formatPositiveNumber(dataset.request.timeoutMs),
    mappingMode: dataset.mapping.mode,
    objectPath: dataset.mapping.mode === "object" ? dataset.mapping.objectPath : "values",
    arrayPath: dataset.mapping.mode === "array" ? dataset.mapping.arrayPath : "items",
    keyField: dataset.mapping.mode === "array" ? dataset.mapping.keyField : "key",
    valueField: dataset.mapping.mode === "array" ? dataset.mapping.valueField : "value",
  };
}

function buildMappingFromDraft(draft: RuntimeDatasetDraft): RuntimeHttpDatasetMapping {
  if (draft.mappingMode === "object") {
    return {
      mode: "object",
      objectPath: draft.objectPath.trim(),
    };
  }

  if (draft.mappingMode === "array") {
    return {
      mode: "array",
      arrayPath: draft.arrayPath.trim(),
      keyField: draft.keyField.trim(),
      valueField: draft.valueField.trim(),
    };
  }

  return { mode: "v1" };
}

function buildEntriesFromDraft(
  entries: readonly RuntimeDatasetDraftEntry[],
): RuntimeHttpDatasetEntry[] {
  return entries.map((entry) => ({
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  }));
}

function buildDatasetFromDraft(params: {
  draft: RuntimeDatasetDraft;
  previous: ReadonlyRuntimeHttpDataset;
}): RuntimeHttpDataset {
  const method =
    params.draft.method === RuntimeHttpDatasetMethodValue.GET
      ? RuntimeHttpDatasetMethodValue.GET
      : RuntimeHttpDatasetMethodValue.POST;

  return {
    id: params.previous.id,
    name: params.draft.name.trim(),
    enabled: params.draft.enabled,
    request: {
      method,
      url: params.draft.url,
      query: buildEntriesFromDraft(params.draft.query),
      headers: buildEntriesFromDraft(params.draft.headers),
      ...(method === RuntimeHttpDatasetMethodValue.POST ? { bodyJson: params.draft.bodyJson } : {}),
      includeRequiredKeys: params.draft.includeRequiredKeys,
      requiredKeysParamName: params.draft.requiredKeysParamName.trim(),
      intervalMs: parsePositiveInteger(params.draft.intervalMs, params.previous.request.intervalMs),
      timeoutMs: parsePositiveInteger(params.draft.timeoutMs, params.previous.request.timeoutMs),
    },
    mapping: buildMappingFromDraft(params.draft),
  };
}

export function useRuntimeDatasetDrafts(params: {
  datasets: ComputedRef<readonly ReadonlyRuntimeHttpDataset[]>;
  enabled: ComputedRef<boolean>;
  addDataset: (params?: {
    name?: string;
    fallbackName?: string;
  }) => RuntimeDatasetIdActionResult<{ readonly datasetId: string }> | string | void;
  patchDataset: (dataset: RuntimeHttpDataset) => RuntimeDatasetActionResult | void;
  duplicateDataset: (params: {
    datasetId: string;
    nameSuffix?: string;
  }) => RuntimeDatasetIdActionResult<{ readonly datasetId: string }> | string | null | void;
  removeDataset: (datasetId: string) => RuntimeDatasetActionResult | void;
  setDatasetEnabled: (params: {
    datasetId: string;
    enabled: boolean;
  }) => RuntimeDatasetActionResult | void;
  reorderDataset: (params: {
    datasetId: string;
    toIndex: number;
  }) => RuntimeDatasetActionResult | void;
  resolveFreshDatasets?: () => readonly ReadonlyRuntimeHttpDataset[];
}) {
  const isComponentSetup = getCurrentInstance() !== null;
  const store = isComponentSetup ? useEditorScopedStore() : null;
  const owner = isComponentSetup ? useEditorScopedOwner() : {};
  const coordinator = store ? getEditorStoreRuntime(store)?.controlDraftCoordinator : undefined;
  const selectedDatasetId = ref<string | null>(null);
  const editingKey = ref<string | null>(null);
  const draftById = reactive<Record<string, RuntimeDatasetDraft>>({});
  let token: ControlDraftToken | null = null;

  const selectedDataset = computed(
    () => params.datasets.value.find((dataset) => dataset.id === selectedDatasetId.value) ?? null,
  );
  const selectedDraft = computed(() =>
    selectedDatasetId.value ? (draftById[selectedDatasetId.value] ?? null) : null,
  );

  function resolveDatasets(): readonly ReadonlyRuntimeHttpDataset[] {
    return params.resolveFreshDatasets?.() ?? params.datasets.value;
  }

  function clearDrafts(): void {
    for (const id of Object.keys(draftById)) delete draftById[id];
  }

  function syncDrafts(datasets: readonly ReadonlyRuntimeHttpDataset[]): void {
    const ids = new Set<string>();
    for (const dataset of datasets) {
      ids.add(dataset.id);
      draftById[dataset.id] = createDraft(dataset);
    }

    for (const id of Object.keys(draftById)) {
      if (!ids.has(id)) delete draftById[id];
    }

    if (!selectedDatasetId.value || !ids.has(selectedDatasetId.value)) {
      selectedDatasetId.value = datasets[0]?.id ?? null;
    }
  }

  function syncFromFreshDatasets(): void {
    syncDrafts(resolveDatasets());
  }

  function rollbackDraft(datasetId: string): void {
    const dataset = params.datasets.value.find((item) => item.id === datasetId);
    if (!dataset) return;
    draftById[datasetId] = createDraft(dataset);
  }

  function cancelDraft(): boolean {
    const current = token;
    if (!current || !coordinator) return false;
    const canceled = coordinator.cancel(current);
    if (!canceled) token = null;
    return canceled;
  }

  function beginDraft(datasetId: string, field: string): void {
    if (!coordinator || !params.enabled.value) return;
    if (token?.targetKey === `runtimeDataset:${datasetId}` && token.fieldKey === field) return;
    token = coordinator.begin({
      owner,
      targetKey: `runtimeDataset:${datasetId}`,
      fieldKey: field,
      changed: true,
      restore: () => {
        token = null;
        editingKey.value = null;
        rollbackDraft(datasetId);
      },
    });
  }

  function extractDatasetId(
    result: RuntimeDatasetIdActionResult<{ readonly datasetId: string }> | string | null | void,
  ): string | null {
    if (typeof result === "string") return result;
    return result?.status === "changed" ? (result.output?.datasetId ?? null) : null;
  }

  function normalizeActionResult(
    result: RuntimeDatasetActionResult | void,
  ): RuntimeDatasetActionResult {
    // Lightweight composable consumers historically returned void. Store actions now return the
    // command result, while retaining this fallback keeps the composable usable in isolated tests.
    return result ?? { status: "changed" };
  }

  function selectDataset(datasetId: string): void {
    if (!resolveDatasets().some((dataset) => dataset.id === datasetId)) return;
    cancelDraft();
    selectedDatasetId.value = datasetId;
  }

  function addDataset(): void {
    if (!params.enabled.value) return;
    cancelDraft();
    const id = extractDatasetId(params.addDataset());
    if (!id) return;
    selectedDatasetId.value = id;
    syncFromFreshDatasets();
  }

  function duplicateSelectedDataset(nameSuffix: string): void {
    if (!params.enabled.value) return;
    if (!selectedDatasetId.value) return;
    cancelDraft();
    const id = extractDatasetId(
      params.duplicateDataset({ datasetId: selectedDatasetId.value, nameSuffix }),
    );
    if (id) selectedDatasetId.value = id;
    syncFromFreshDatasets();
  }

  function removeSelectedDataset(): void {
    if (!params.enabled.value) return;
    const selectedId = selectedDatasetId.value;
    if (!selectedId) return;

    const datasets = params.datasets.value;
    const index = datasets.findIndex((dataset) => dataset.id === selectedId);
    const fallbackId = datasets[index + 1]?.id ?? datasets[index - 1]?.id ?? null;

    cancelDraft();
    const result = normalizeActionResult(params.removeDataset(selectedId));
    if (result.status !== "changed") return;
    selectedDatasetId.value = fallbackId;
    editingKey.value = null;
    syncFromFreshDatasets();
  }

  function moveSelectedDataset(direction: -1 | 1): void {
    if (!params.enabled.value) return;
    const selectedId = selectedDatasetId.value;
    if (!selectedId) return;

    const index = params.datasets.value.findIndex((dataset) => dataset.id === selectedId);
    if (index < 0) return;
    cancelDraft();
    params.reorderDataset({ datasetId: selectedId, toIndex: index + direction });
    syncFromFreshDatasets();
  }

  function setDatasetEnabled(datasetId: string, enabled: boolean): void {
    if (!params.enabled.value) return;
    cancelDraft();
    const draft = draftById[datasetId];
    if (draft) draft.enabled = enabled;
    params.setDatasetEnabled({ datasetId, enabled });
    syncFromFreshDatasets();
  }

  function commitDraft(datasetId: string): RuntimeDatasetActionResult {
    const draft = draftById[datasetId];
    const previous = resolveDatasets().find((dataset) => dataset.id === datasetId);
    if (!draft || !previous) return { status: "no-op" };
    if (!params.enabled.value) {
      rollbackDraft(datasetId);
      return { status: "no-op" };
    }
    if (!draft.name.trim()) {
      rollbackDraft(datasetId);
      return { status: "no-op" };
    }

    const result = normalizeActionResult(
      params.patchDataset(buildDatasetFromDraft({ draft, previous })),
    );
    syncFromFreshDatasets();
    return result;
  }

  function setField(field: RuntimeDatasetDraftField, value: string | boolean): void {
    if (!params.enabled.value) return;
    let draft = selectedDraft.value;
    if (!draft) return;

    if (field === "includeRequiredKeys") {
      if (!coordinator) {
        draft.includeRequiredKeys = Boolean(value);
        return;
      }
      cancelDraft();
      draft = selectedDraft.value;
      if (!draft) return;
      draft.includeRequiredKeys = Boolean(value);
      commitDraft(draft.id);
      return;
    }

    if (field === "method") {
      if (!coordinator) {
        draft.method =
          value === RuntimeHttpDatasetMethodValue.GET
            ? RuntimeHttpDatasetMethodValue.GET
            : RuntimeHttpDatasetMethodValue.POST;
        return;
      }
      cancelDraft();
      draft = selectedDraft.value;
      if (!draft) return;
      draft.method =
        value === RuntimeHttpDatasetMethodValue.GET
          ? RuntimeHttpDatasetMethodValue.GET
          : RuntimeHttpDatasetMethodValue.POST;
      commitDraft(draft.id);
      return;
    }

    if (field === "mappingMode") {
      if (value === "object" || value === "array" || value === "v1") {
        if (!coordinator) {
          draft.mappingMode = value;
          return;
        }
        cancelDraft();
        draft = selectedDraft.value;
        if (!draft) return;
        draft.mappingMode = value;
        commitDraft(draft.id);
      }
      return;
    }

    if (typeof value !== "string") return;
    beginDraft(draft.id, field);
    draft = selectedDraft.value;
    if (!draft) return;
    draft[field] = value;
  }

  function setEntryField(paramsInput: {
    target: RuntimeDatasetEntryTarget;
    entryId: string;
    field: RuntimeDatasetDraftEntryField;
    value: string | boolean;
  }): void {
    if (!params.enabled.value) return;
    let draft = selectedDraft.value;
    if (!draft) return;
    let entry = draft[paramsInput.target].find((item) => item.id === paramsInput.entryId);
    if (!entry) return;

    if (paramsInput.field === "enabled") {
      if (!coordinator) {
        entry.enabled = Boolean(paramsInput.value);
        return;
      }
      cancelDraft();
      draft = selectedDraft.value;
      entry = draft?.[paramsInput.target].find((item) => item.id === paramsInput.entryId);
      if (!draft || !entry) return;
      entry.enabled = Boolean(paramsInput.value);
      commitDraft(draft.id);
      return;
    }

    if (typeof paramsInput.value !== "string") return;
    beginDraft(draft.id, `${paramsInput.target}:${paramsInput.entryId}:${paramsInput.field}`);
    entry = selectedDraft.value?.[paramsInput.target].find(
      (item) => item.id === paramsInput.entryId,
    );
    if (!entry) return;
    entry[paramsInput.field] = paramsInput.value;
  }

  function addEntry(target: RuntimeDatasetEntryTarget): void {
    if (!params.enabled.value) return;
    cancelDraft();
    const draft = selectedDraft.value;
    if (!draft) return;
    const keys = new Set(draft[target].map((entry) => entry.key));
    let key = "key";
    let suffix = 2;
    while (keys.has(key)) key = `key${suffix++}`;
    draft[target].push({ id: createUuid(), key, value: "", enabled: true });
    commitDraft(draft.id);
  }

  function removeEntry(target: RuntimeDatasetEntryTarget, entryId: string): void {
    if (!params.enabled.value) return;
    cancelDraft();
    const draft = selectedDraft.value;
    if (!draft) return;
    draft[target] = draft[target].filter((entry) => entry.id !== entryId);
    commitDraft(draft.id);
  }

  function onFocus(field: string): void {
    const id = selectedDatasetId.value;
    editingKey.value = id ? `${id}:${field}` : null;
  }

  function onBlur(): void {
    const current = token;
    editingKey.value = null;
    if (!coordinator) {
      const selectedId = selectedDatasetId.value;
      if (selectedId) commitDraft(selectedId);
      return;
    }
    if (!current) return;
    const result = coordinator.commit(current, () =>
      commitDraft(current.targetKey.slice("runtimeDataset:".length)),
    );
    if (result !== undefined) token = null;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      )
        target.blur();
      return;
    }

    if (event.key === "Escape" && (token || !coordinator)) {
      if (event.cancelable) event.preventDefault();
      const id = selectedDatasetId.value;
      if (id) {
        cancelDraft();
        rollbackDraft(id);
      }
    }
  }

  watch(
    params.datasets,
    (datasets) => {
      cancelDraft();
      editingKey.value = null;
      syncDrafts(datasets);
    },
    { immediate: true, deep: true },
  );

  watch(params.enabled, (enabled) => {
    if (enabled) return;
    cancelDraft();
    editingKey.value = null;
    syncDrafts(params.datasets.value);
  });

  if (isComponentSetup) {
    onScopeDispose(() => {
      cancelDraft();
    });
  }

  return {
    draftById,
    selectedDatasetId,
    selectedDataset,
    selectedDraft,
    editingKey,
    cancelActiveDraft: cancelDraft,
    selectDataset,
    addDataset,
    duplicateSelectedDataset,
    removeSelectedDataset,
    moveSelectedDataset,
    setDatasetEnabled,
    setField,
    setEntryField,
    addEntry,
    removeEntry,
    onFocus,
    onBlur,
    onKeydown,
    commitDraft,
    rollbackDraft,
    clearDrafts,
  };
}
