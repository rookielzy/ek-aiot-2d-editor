import {
  RuntimeHttpDatasetMethod,
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetEntry,
  type RuntimeHttpDatasetMapping,
  type RuntimeHttpDatasetMethod as RuntimeHttpDatasetMethodType,
} from "@ek-aiot/2d-editor-core";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { parseFiniteNumber } from "../utils/numberInput";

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
  method: RuntimeHttpDatasetMethodType;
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
    params.draft.method === RuntimeHttpDatasetMethod.GET
      ? RuntimeHttpDatasetMethod.GET
      : RuntimeHttpDatasetMethod.POST;

  return {
    id: params.previous.id,
    name: params.draft.name.trim(),
    enabled: params.draft.enabled,
    request: {
      method,
      url: params.draft.url,
      query: buildEntriesFromDraft(params.draft.query),
      headers: buildEntriesFromDraft(params.draft.headers),
      bodyJson: method === RuntimeHttpDatasetMethod.POST ? params.draft.bodyJson : undefined,
      includeRequiredKeys: params.draft.includeRequiredKeys,
      requiredKeysParamName: params.draft.requiredKeysParamName,
      intervalMs: parsePositiveInteger(params.draft.intervalMs, params.previous.request.intervalMs),
      timeoutMs: parsePositiveInteger(params.draft.timeoutMs, params.previous.request.timeoutMs),
    },
    mapping: buildMappingFromDraft(params.draft),
  };
}

function createDraftMap(
  datasets: readonly RuntimeHttpDataset[],
): Record<string, RuntimeDatasetDraft> {
  const next: Record<string, RuntimeDatasetDraft> = {};
  for (const dataset of datasets) next[dataset.id] = createDraft(dataset);
  return next;
}

export function useRuntimeDatasetDrafts(params: {
  datasets: readonly RuntimeHttpDataset[];
  datasetsRevision: number;
  enabled: boolean;
  addDataset: (params?: { name?: string; fallbackName?: string }) => string;
  patchDataset: (dataset: RuntimeHttpDataset) => void;
  duplicateDataset: (params: { datasetId: string; nameSuffix?: string }) => string | null;
  removeDataset: (datasetId: string) => void;
  setDatasetEnabled: (params: { datasetId: string; enabled: boolean }) => void;
  reorderDataset: (params: { datasetId: string; toIndex: number }) => void;
  resolveFreshDatasets?: () => readonly RuntimeHttpDataset[];
}) {
  const [selectedDatasetId, setSelectedDatasetIdState] = useState<string | null>(null);
  const [editingKey, setEditingKeyState] = useState<string | null>(null);
  const [draftById, setDraftByIdState] = useState<Record<string, RuntimeDatasetDraft>>({});

  const datasetsRef = useRef(params.datasets);
  const enabledRef = useRef(params.enabled);
  const selectedDatasetIdRef = useRef(selectedDatasetId);
  const editingKeyRef = useRef(editingKey);
  const draftByIdRef = useRef(draftById);

  datasetsRef.current = params.datasets;
  enabledRef.current = params.enabled;
  selectedDatasetIdRef.current = selectedDatasetId;
  editingKeyRef.current = editingKey;
  draftByIdRef.current = draftById;

  const selectedDataset = useMemo(
    () => params.datasets.find((dataset) => dataset.id === selectedDatasetId) ?? null,
    [params.datasets, params.datasetsRevision, selectedDatasetId],
  );
  const selectedDraft = selectedDatasetId ? (draftById[selectedDatasetId] ?? null) : null;

  function setSelectedDatasetId(next: string | null): void {
    selectedDatasetIdRef.current = next;
    setSelectedDatasetIdState(next);
  }

  function setEditingKey(next: string | null): void {
    editingKeyRef.current = next;
    setEditingKeyState(next);
  }

  function replaceDraftById(next: Record<string, RuntimeDatasetDraft>): void {
    draftByIdRef.current = next;
    setDraftByIdState(next);
  }

  function updateDraftById(
    updater: (current: Record<string, RuntimeDatasetDraft>) => Record<string, RuntimeDatasetDraft>,
  ): void {
    const next = updater(draftByIdRef.current);
    replaceDraftById(next);
  }

  function resolveDatasets(): readonly RuntimeHttpDataset[] {
    return params.resolveFreshDatasets?.() ?? datasetsRef.current;
  }

  function clearDrafts(): void {
    replaceDraftById({});
  }

  function syncDrafts(datasets: readonly RuntimeHttpDataset[]): void {
    replaceDraftById(createDraftMap(datasets));
    const ids = new Set(datasets.map((dataset) => dataset.id));
    const selectedId = selectedDatasetIdRef.current;
    if (!selectedId || !ids.has(selectedId)) {
      setSelectedDatasetId(datasets[0]?.id ?? null);
    }
  }

  function syncFromFreshDatasets(): void {
    const fresh = resolveDatasets();
    datasetsRef.current = fresh;
    syncDrafts(fresh);
  }

  function rollbackDraft(datasetId: string): void {
    const dataset = datasetsRef.current.find((item) => item.id === datasetId);
    if (!dataset) return;
    updateDraftById((current) => ({ ...current, [datasetId]: createDraft(dataset) }));
  }

  function selectDataset(datasetId: string): void {
    setSelectedDatasetId(datasetId);
  }

  function addDataset(): void {
    if (!enabledRef.current) return;
    const id = params.addDataset();
    setSelectedDatasetId(id);
    syncFromFreshDatasets();
  }

  function duplicateSelectedDataset(nameSuffix: string): void {
    if (!enabledRef.current) return;
    const selectedId = selectedDatasetIdRef.current;
    if (!selectedId) return;
    const id = params.duplicateDataset({ datasetId: selectedId, nameSuffix });
    if (id) setSelectedDatasetId(id);
    syncFromFreshDatasets();
  }

  function removeSelectedDataset(): void {
    if (!enabledRef.current) return;
    const selectedId = selectedDatasetIdRef.current;
    if (!selectedId) return;

    const datasets = datasetsRef.current;
    const index = datasets.findIndex((dataset) => dataset.id === selectedId);
    const fallbackId = datasets[index + 1]?.id ?? datasets[index - 1]?.id ?? null;

    params.removeDataset(selectedId);
    setSelectedDatasetId(fallbackId);
    setEditingKey(null);
    syncFromFreshDatasets();
  }

  function moveSelectedDataset(direction: -1 | 1): void {
    if (!enabledRef.current) return;
    const selectedId = selectedDatasetIdRef.current;
    if (!selectedId) return;

    const index = datasetsRef.current.findIndex((dataset) => dataset.id === selectedId);
    if (index < 0) return;
    params.reorderDataset({ datasetId: selectedId, toIndex: index + direction });
    syncFromFreshDatasets();
  }

  function setDatasetEnabled(datasetId: string, enabled: boolean): void {
    if (!enabledRef.current) return;
    updateDraftById((current) => {
      const draft = current[datasetId];
      if (!draft) return current;
      return { ...current, [datasetId]: { ...draft, enabled } };
    });
    params.setDatasetEnabled({ datasetId, enabled });
    syncFromFreshDatasets();
  }

  function commitDraft(datasetId: string): void {
    const draft = draftByIdRef.current[datasetId];
    const previous = datasetsRef.current.find((dataset) => dataset.id === datasetId);
    if (!draft || !previous) return;
    if (!enabledRef.current) {
      rollbackDraft(datasetId);
      return;
    }

    params.patchDataset(buildDatasetFromDraft({ draft, previous }));
    syncFromFreshDatasets();
  }

  function setField(field: RuntimeDatasetDraftField, value: string | boolean): void {
    const id = selectedDatasetIdRef.current;
    if (!id) return;

    updateDraftById((current) => {
      const draft = current[id];
      if (!draft) return current;

      if (field === "includeRequiredKeys") {
        return { ...current, [id]: { ...draft, includeRequiredKeys: Boolean(value) } };
      }

      if (field === "method") {
        const method =
          value === RuntimeHttpDatasetMethod.GET
            ? RuntimeHttpDatasetMethod.GET
            : RuntimeHttpDatasetMethod.POST;
        return { ...current, [id]: { ...draft, method } };
      }

      if (field === "mappingMode") {
        if (value !== "object" && value !== "array" && value !== "v1") return current;
        return { ...current, [id]: { ...draft, mappingMode: value } };
      }

      if (typeof value !== "string") return current;
      return { ...current, [id]: { ...draft, [field]: value } };
    });
  }

  function setEntryField(paramsInput: {
    target: RuntimeDatasetEntryTarget;
    entryId: string;
    field: RuntimeDatasetDraftEntryField;
    value: string | boolean;
  }): void {
    const id = selectedDatasetIdRef.current;
    if (!id) return;

    updateDraftById((current) => {
      const draft = current[id];
      if (!draft) return current;
      const entries = draft[paramsInput.target].map((entry) => {
        if (entry.id !== paramsInput.entryId) return entry;
        if (paramsInput.field === "enabled") {
          return { ...entry, enabled: Boolean(paramsInput.value) };
        }
        if (typeof paramsInput.value !== "string") return entry;
        return { ...entry, [paramsInput.field]: paramsInput.value };
      });
      return { ...current, [id]: { ...draft, [paramsInput.target]: entries } };
    });
  }

  function addEntry(target: RuntimeDatasetEntryTarget): void {
    const id = selectedDatasetIdRef.current;
    if (!id) return;
    updateDraftById((current) => {
      const draft = current[id];
      if (!draft) return current;
      const entries = [
        ...draft[target],
        { id: crypto.randomUUID(), key: "", value: "", enabled: true },
      ];
      return { ...current, [id]: { ...draft, [target]: entries } };
    });
    commitDraft(id);
  }

  function removeEntry(target: RuntimeDatasetEntryTarget, entryId: string): void {
    const id = selectedDatasetIdRef.current;
    if (!id) return;
    updateDraftById((current) => {
      const draft = current[id];
      if (!draft) return current;
      const entries = draft[target].filter((entry) => entry.id !== entryId);
      return { ...current, [id]: { ...draft, [target]: entries } };
    });
    commitDraft(id);
  }

  function onFocus(field: string): void {
    const id = selectedDatasetIdRef.current;
    setEditingKey(id ? `${id}:${field}` : null);
  }

  function onBlur(): void {
    const id = selectedDatasetIdRef.current;
    setEditingKey(null);
    if (id) commitDraft(id);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    if (event.key === "Enter") {
      if (event.cancelable) event.preventDefault();
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) target.blur();
      return;
    }

    if (event.key === "Escape") {
      if (event.cancelable) event.preventDefault();
      const id = selectedDatasetIdRef.current;
      if (id) rollbackDraft(id);
    }
  }

  useEffect(() => {
    datasetsRef.current = params.datasets;
    if (editingKeyRef.current !== null) return;
    syncDrafts(params.datasets);
  }, [params.datasets, params.datasetsRevision]);

  useEffect(() => {
    enabledRef.current = params.enabled;
    if (params.enabled) return;
    setEditingKey(null);
    syncDrafts(params.datasets);
  }, [params.enabled, params.datasets, params.datasetsRevision]);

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
    onKeyDown,
    commitDraft,
    rollbackDraft,
    clearDrafts,
  };
}
