import { computed, reactive, ref, watch, type ComputedRef } from "vue";

import type {
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMethod,
} from "../../types/schema";
import { RuntimeHttpDatasetMethod as RuntimeHttpDatasetMethodValue } from "../../types/schema";
import { parseFiniteNumber } from "../../utils/numberInput";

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

function formatPositiveNumber(value: number): string {
  return Number.isFinite(value) ? String(Math.max(1, Math.trunc(value))) : "";
}

function parsePositiveInteger(raw: string, fallback: number): number {
  const value = parseFiniteNumber(raw);
  if (value === null) return fallback;
  return Math.max(1, Math.trunc(value));
}

function createDraftEntry(entry: RuntimeHttpDatasetEntry): RuntimeDatasetDraftEntry {
  return {
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  };
}

function createDraft(dataset: RuntimeHttpDataset): RuntimeDatasetDraft {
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
  previous: RuntimeHttpDataset;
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
      bodyJson: method === RuntimeHttpDatasetMethodValue.POST ? params.draft.bodyJson : undefined,
      includeRequiredKeys: params.draft.includeRequiredKeys,
      requiredKeysParamName: params.draft.requiredKeysParamName,
      intervalMs: parsePositiveInteger(params.draft.intervalMs, params.previous.request.intervalMs),
      timeoutMs: parsePositiveInteger(params.draft.timeoutMs, params.previous.request.timeoutMs),
    },
    mapping: buildMappingFromDraft(params.draft),
  };
}

export function useRuntimeDatasetDrafts(params: {
  datasets: ComputedRef<readonly RuntimeHttpDataset[]>;
  enabled: ComputedRef<boolean>;
  addDataset: (params?: { name?: string; fallbackName?: string }) => string;
  patchDataset: (dataset: RuntimeHttpDataset) => void;
  duplicateDataset: (params: { datasetId: string; nameSuffix?: string }) => string | null;
  removeDataset: (datasetId: string) => void;
  setDatasetEnabled: (params: { datasetId: string; enabled: boolean }) => void;
  reorderDataset: (params: { datasetId: string; toIndex: number }) => void;
  resolveFreshDatasets?: () => readonly RuntimeHttpDataset[];
}) {
  const selectedDatasetId = ref<string | null>(null);
  const editingKey = ref<string | null>(null);
  const draftById = reactive<Record<string, RuntimeDatasetDraft>>({});

  const selectedDataset = computed(
    () => params.datasets.value.find((dataset) => dataset.id === selectedDatasetId.value) ?? null,
  );
  const selectedDraft = computed(() =>
    selectedDatasetId.value ? (draftById[selectedDatasetId.value] ?? null) : null,
  );

  function resolveDatasets(): readonly RuntimeHttpDataset[] {
    return params.resolveFreshDatasets?.() ?? params.datasets.value;
  }

  function clearDrafts(): void {
    for (const id of Object.keys(draftById)) delete draftById[id];
  }

  function syncDrafts(datasets: readonly RuntimeHttpDataset[]): void {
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

  function selectDataset(datasetId: string): void {
    selectedDatasetId.value = datasetId;
  }

  function addDataset(): void {
    if (!params.enabled.value) return;
    const id = params.addDataset();
    selectedDatasetId.value = id;
    syncFromFreshDatasets();
  }

  function duplicateSelectedDataset(nameSuffix: string): void {
    if (!params.enabled.value) return;
    if (!selectedDatasetId.value) return;
    const id = params.duplicateDataset({ datasetId: selectedDatasetId.value, nameSuffix });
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

    params.removeDataset(selectedId);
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
    params.reorderDataset({ datasetId: selectedId, toIndex: index + direction });
    syncFromFreshDatasets();
  }

  function setDatasetEnabled(datasetId: string, enabled: boolean): void {
    if (!params.enabled.value) return;
    const draft = draftById[datasetId];
    if (draft) draft.enabled = enabled;
    params.setDatasetEnabled({ datasetId, enabled });
    syncFromFreshDatasets();
  }

  function commitDraft(datasetId: string): void {
    const draft = draftById[datasetId];
    const previous = params.datasets.value.find((dataset) => dataset.id === datasetId);
    if (!draft || !previous) return;
    if (!params.enabled.value) {
      rollbackDraft(datasetId);
      return;
    }

    params.patchDataset(buildDatasetFromDraft({ draft, previous }));
    syncFromFreshDatasets();
  }

  function setField(field: RuntimeDatasetDraftField, value: string | boolean): void {
    const draft = selectedDraft.value;
    if (!draft) return;

    if (field === "includeRequiredKeys") {
      draft.includeRequiredKeys = Boolean(value);
      return;
    }

    if (field === "method") {
      draft.method =
        value === RuntimeHttpDatasetMethodValue.GET
          ? RuntimeHttpDatasetMethodValue.GET
          : RuntimeHttpDatasetMethodValue.POST;
      return;
    }

    if (field === "mappingMode") {
      if (value === "object" || value === "array" || value === "v1") draft.mappingMode = value;
      return;
    }

    if (typeof value !== "string") return;
    draft[field] = value;
  }

  function setEntryField(paramsInput: {
    target: RuntimeDatasetEntryTarget;
    entryId: string;
    field: RuntimeDatasetDraftEntryField;
    value: string | boolean;
  }): void {
    const draft = selectedDraft.value;
    if (!draft) return;
    const entry = draft[paramsInput.target].find((item) => item.id === paramsInput.entryId);
    if (!entry) return;

    if (paramsInput.field === "enabled") {
      entry.enabled = Boolean(paramsInput.value);
      return;
    }

    if (typeof paramsInput.value !== "string") return;
    entry[paramsInput.field] = paramsInput.value;
  }

  function addEntry(target: RuntimeDatasetEntryTarget): void {
    const draft = selectedDraft.value;
    if (!draft) return;
    draft[target].push({ id: crypto.randomUUID(), key: "", value: "", enabled: true });
    commitDraft(draft.id);
  }

  function removeEntry(target: RuntimeDatasetEntryTarget, entryId: string): void {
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
    const id = selectedDatasetId.value;
    editingKey.value = null;
    if (id) commitDraft(id);
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      const id = selectedDatasetId.value;
      if (id) rollbackDraft(id);
    }
  }

  watch(
    params.datasets,
    (datasets) => {
      if (editingKey.value !== null) return;
      syncDrafts(datasets);
    },
    { immediate: true, deep: true },
  );

  watch(params.enabled, (enabled) => {
    if (enabled) return;
    editingKey.value = null;
    syncDrafts(params.datasets.value);
  });

  return {
    draftById,
    selectedDatasetId,
    selectedDataset,
    selectedDraft,
    editingKey,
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
