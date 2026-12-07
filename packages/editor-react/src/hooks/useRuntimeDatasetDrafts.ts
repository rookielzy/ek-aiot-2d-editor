import { createUuid } from "@ek-aiot/uuid";
import {
  RuntimeHttpDatasetMethod,
  type AddRuntimeHttpDatasetCommandOutput,
  type DeepReadonly,
  type DocumentCommandExecutionResult,
  type DuplicateRuntimeHttpDatasetCommandOutput,
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetEntry,
  type RuntimeHttpDatasetMapping,
  type RuntimeHttpDatasetMethod as RuntimeHttpDatasetMethodType,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo, useRef, useState } from "react";

import type { ControlDraftCommitResult } from "../controller/controlDraftCoordinator";
import { getEditorControllerControlDraftCoordinator } from "../controller/editorController";
import { parseFiniteNumber } from "../utils/numberInput";
import { useControlDraftSession } from "./useControlDraftSession";
import { useEditorController } from "./useEditorController";

export type RuntimeDatasetEntryTarget = "query" | "headers";
export type RuntimeDatasetTextDraftField =
  | "name"
  | "url"
  | "bodyJson"
  | "requiredKeysParamName"
  | "intervalMs"
  | "timeoutMs"
  | "objectPath"
  | "arrayPath"
  | "keyField"
  | "valueField";
export type RuntimeDatasetEntryTextField = "key" | "value";
export type ReadonlyRuntimeHttpDataset = DeepReadonly<RuntimeHttpDataset>;
export type ReadonlyRuntimeHttpDatasetEntry = DeepReadonly<RuntimeHttpDatasetEntry>;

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

const NO_OP_RESULT: ControlDraftCommitResult = Object.freeze({ status: "no-op" });

function formatPositiveNumber(value: number): string {
  return Number.isFinite(value) ? String(Math.max(1, Math.trunc(value))) : "";
}

function cloneEntry(entry: ReadonlyRuntimeHttpDatasetEntry): RuntimeHttpDatasetEntry {
  return {
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  };
}

function cloneMapping(mapping: DeepReadonly<RuntimeHttpDatasetMapping>): RuntimeHttpDatasetMapping {
  if (mapping.mode === "object") {
    return { mode: "object", objectPath: mapping.objectPath };
  }
  if (mapping.mode === "array") {
    return {
      mode: "array",
      arrayPath: mapping.arrayPath,
      keyField: mapping.keyField,
      valueField: mapping.valueField,
    };
  }
  return { mode: "v1" };
}

function cloneDataset(dataset: ReadonlyRuntimeHttpDataset): RuntimeHttpDataset {
  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    request: {
      method: dataset.request.method,
      url: dataset.request.url,
      query: dataset.request.query.map(cloneEntry),
      headers: dataset.request.headers.map(cloneEntry),
      ...(dataset.request.bodyJson === undefined ? {} : { bodyJson: dataset.request.bodyJson }),
      includeRequiredKeys: dataset.request.includeRequiredKeys,
      requiredKeysParamName: dataset.request.requiredKeysParamName,
      intervalMs: dataset.request.intervalMs,
      timeoutMs: dataset.request.timeoutMs,
    },
    mapping: cloneMapping(dataset.mapping),
  };
}

function createDraftEntry(entry: ReadonlyRuntimeHttpDatasetEntry): RuntimeDatasetDraftEntry {
  return cloneEntry(entry);
}

function canonicalFieldValue(
  dataset: ReadonlyRuntimeHttpDataset | null,
  field: RuntimeDatasetTextDraftField,
): string {
  if (!dataset) return "";
  switch (field) {
    case "name":
      return dataset.name;
    case "url":
      return dataset.request.url;
    case "bodyJson":
      return dataset.request.bodyJson ?? "";
    case "requiredKeysParamName":
      return dataset.request.requiredKeysParamName;
    case "intervalMs":
      return formatPositiveNumber(dataset.request.intervalMs);
    case "timeoutMs":
      return formatPositiveNumber(dataset.request.timeoutMs);
    case "objectPath":
      return dataset.mapping.mode === "object" ? dataset.mapping.objectPath : "values";
    case "arrayPath":
      return dataset.mapping.mode === "array" ? dataset.mapping.arrayPath : "items";
    case "keyField":
      return dataset.mapping.mode === "array" ? dataset.mapping.keyField : "key";
    case "valueField":
      return dataset.mapping.mode === "array" ? dataset.mapping.valueField : "value";
  }
}

function applyTextField(
  dataset: ReadonlyRuntimeHttpDataset,
  field: RuntimeDatasetTextDraftField,
  raw: string,
): RuntimeHttpDataset | null {
  const next = cloneDataset(dataset);
  switch (field) {
    case "name": {
      const value = raw.trim();
      if (value.length === 0) return null;
      next.name = value;
      break;
    }
    case "url":
      next.request.url = raw;
      break;
    case "bodyJson":
      if (next.request.method !== RuntimeHttpDatasetMethod.POST) return null;
      next.request.bodyJson = raw;
      break;
    case "requiredKeysParamName":
      next.request.requiredKeysParamName = raw.trim();
      break;
    case "intervalMs":
    case "timeoutMs": {
      const value = parseFiniteNumber(raw);
      if (value === null) return null;
      next.request[field] = Math.max(1, Math.trunc(value));
      break;
    }
    case "objectPath":
      if (next.mapping.mode !== "object") return null;
      next.mapping.objectPath = raw.trim();
      break;
    case "arrayPath":
    case "keyField":
    case "valueField":
      if (next.mapping.mode !== "array") return null;
      next.mapping[field] = raw.trim();
      break;
  }
  return next;
}

function findDataset(
  datasets: readonly ReadonlyRuntimeHttpDataset[],
  datasetId: string | null,
): ReadonlyRuntimeHttpDataset | null {
  if (!datasetId) return null;
  return datasets.find((dataset) => dataset.id === datasetId) ?? null;
}

export function useRuntimeDatasetDrafts(params: {
  datasets: readonly ReadonlyRuntimeHttpDataset[];
  datasetsRevision: number;
  enabled: boolean;
  addDataset: (params?: {
    name?: string;
    fallbackName?: string;
  }) => DocumentCommandExecutionResult<AddRuntimeHttpDatasetCommandOutput>;
  patchDataset: (dataset: RuntimeHttpDataset) => ControlDraftCommitResult;
  duplicateDataset: (params: {
    datasetId: string;
    nameSuffix?: string;
  }) => DocumentCommandExecutionResult<DuplicateRuntimeHttpDatasetCommandOutput>;
  removeDataset: (datasetId: string) => ControlDraftCommitResult;
  setDatasetEnabled: (params: { datasetId: string; enabled: boolean }) => ControlDraftCommitResult;
  reorderDataset: (params: { datasetId: string; toIndex: number }) => ControlDraftCommitResult;
  resolveFreshDatasets?: () => readonly ReadonlyRuntimeHttpDataset[];
}) {
  const controller = useEditorController();
  const coordinator = getEditorControllerControlDraftCoordinator(controller);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const selectedDatasetIdRef = useRef(selectedDatasetId);
  const enabledRef = useRef(params.enabled);
  const datasetsRef = useRef(params.datasets);
  selectedDatasetIdRef.current = selectedDatasetId;
  enabledRef.current = params.enabled;
  datasetsRef.current = params.datasets;

  const selectedDataset = useMemo(
    () => findDataset(params.datasets, selectedDatasetId),
    [params.datasets, params.datasetsRevision, selectedDatasetId],
  );
  const targetKey = `runtime-dataset:${selectedDataset?.id ?? "none"}`;
  const sessionEnabled = params.enabled && selectedDataset !== null;

  function resolveDatasets(): readonly ReadonlyRuntimeHttpDataset[] {
    return params.resolveFreshDatasets?.() ?? datasetsRef.current;
  }

  function resolveSelectedDataset(): ReadonlyRuntimeHttpDataset | null {
    return findDataset(resolveDatasets(), selectedDatasetIdRef.current);
  }

  function commitField(field: RuntimeDatasetTextDraftField, raw: string): ControlDraftCommitResult {
    const current = resolveSelectedDataset();
    if (!current) return NO_OP_RESULT;
    const next = applyTextField(current, field, raw);
    return next ? params.patchDataset(next) : NO_OP_RESULT;
  }

  const name = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.name",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "name"),
    commit: (value) => commitField("name", value),
  });
  const url = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.request.url",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "url"),
    commit: (value) => commitField("url", value),
  });
  const bodyJson = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.request.bodyJson",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "bodyJson"),
    commit: (value) => commitField("bodyJson", value),
  });
  const requiredKeysParamName = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.request.requiredKeysParamName",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "requiredKeysParamName"),
    commit: (value) => commitField("requiredKeysParamName", value),
  });
  const intervalMs = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.request.intervalMs",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "intervalMs"),
    commit: (value) => commitField("intervalMs", value),
  });
  const timeoutMs = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.request.timeoutMs",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "timeoutMs"),
    commit: (value) => commitField("timeoutMs", value),
  });
  const objectPath = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.mapping.objectPath",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "objectPath"),
    commit: (value) => commitField("objectPath", value),
  });
  const arrayPath = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.mapping.arrayPath",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "arrayPath"),
    commit: (value) => commitField("arrayPath", value),
  });
  const keyField = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.mapping.keyField",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "keyField"),
    commit: (value) => commitField("keyField", value),
  });
  const valueField = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.mapping.valueField",
    enabled: sessionEnabled,
    canonicalValue: canonicalFieldValue(selectedDataset, "valueField"),
    commit: (value) => commitField("valueField", value),
  });

  function sessionFor(field: RuntimeDatasetTextDraftField) {
    switch (field) {
      case "name":
        return name;
      case "url":
        return url;
      case "bodyJson":
        return bodyJson;
      case "requiredKeysParamName":
        return requiredKeysParamName;
      case "intervalMs":
        return intervalMs;
      case "timeoutMs":
        return timeoutMs;
      case "objectPath":
        return objectPath;
      case "arrayPath":
        return arrayPath;
      case "keyField":
        return keyField;
      case "valueField":
        return valueField;
    }
  }

  function commitDiscrete(update: (dataset: RuntimeHttpDataset) => void): ControlDraftCommitResult {
    if (!enabledRef.current) return NO_OP_RESULT;
    coordinator.cancelActive();
    const current = resolveSelectedDataset();
    if (!current) return NO_OP_RESULT;
    const next = cloneDataset(current);
    update(next);
    return params.patchDataset(next);
  }

  function selectDataset(datasetId: string): void {
    if (!findDataset(resolveDatasets(), datasetId)) return;
    coordinator.cancelActive();
    selectedDatasetIdRef.current = datasetId;
    setSelectedDatasetId(datasetId);
  }

  function addDataset(): void {
    if (!enabledRef.current) return;
    coordinator.cancelActive();
    const result = params.addDataset();
    if (result.status !== "changed" || !result.output) return;
    selectedDatasetIdRef.current = result.output.datasetId;
    setSelectedDatasetId(result.output.datasetId);
  }

  function duplicateSelectedDataset(nameSuffix: string): void {
    if (!enabledRef.current) return;
    const datasetId = selectedDatasetIdRef.current;
    if (!datasetId) return;
    coordinator.cancelActive();
    const result = params.duplicateDataset({ datasetId, nameSuffix });
    if (result.status !== "changed" || !result.output) return;
    selectedDatasetIdRef.current = result.output.datasetId;
    setSelectedDatasetId(result.output.datasetId);
  }

  function removeSelectedDataset(): void {
    if (!enabledRef.current) return;
    const datasetId = selectedDatasetIdRef.current;
    if (!datasetId) return;
    const datasets = resolveDatasets();
    const index = datasets.findIndex((dataset) => dataset.id === datasetId);
    if (index < 0) return;
    const fallbackId = datasets[index + 1]?.id ?? datasets[index - 1]?.id ?? null;
    coordinator.cancelActive();
    const result = params.removeDataset(datasetId);
    if (result.status !== "changed") return;
    selectedDatasetIdRef.current = fallbackId;
    setSelectedDatasetId(fallbackId);
  }

  function moveSelectedDataset(direction: -1 | 1): void {
    if (!enabledRef.current) return;
    const datasetId = selectedDatasetIdRef.current;
    if (!datasetId) return;
    const datasets = resolveDatasets();
    const index = datasets.findIndex((dataset) => dataset.id === datasetId);
    if (index < 0) return;
    coordinator.cancelActive();
    params.reorderDataset({ datasetId, toIndex: index + direction });
  }

  function setDatasetEnabled(datasetId: string, enabled: boolean): void {
    if (!enabledRef.current) return;
    coordinator.cancelActive();
    params.setDatasetEnabled({ datasetId, enabled });
  }

  function setMethod(value: string): ControlDraftCommitResult {
    return commitDiscrete((dataset) => {
      dataset.request.method =
        value === RuntimeHttpDatasetMethod.GET
          ? RuntimeHttpDatasetMethod.GET
          : RuntimeHttpDatasetMethod.POST;
      if (dataset.request.method === RuntimeHttpDatasetMethod.GET) {
        delete dataset.request.bodyJson;
      }
    });
  }

  function setMappingMode(value: string): ControlDraftCommitResult {
    return commitDiscrete((dataset) => {
      if (value === "object") dataset.mapping = { mode: "object", objectPath: "values" };
      else if (value === "array") {
        dataset.mapping = {
          mode: "array",
          arrayPath: "items",
          keyField: "key",
          valueField: "value",
        };
      } else dataset.mapping = { mode: "v1" };
    });
  }

  function addEntry(target: RuntimeDatasetEntryTarget): void {
    commitDiscrete((dataset) => {
      const keys = new Set(dataset.request[target].map((entry) => entry.key));
      let key = "key";
      let suffix = 2;
      while (keys.has(key)) {
        key = `key${suffix}`;
        suffix += 1;
      }
      dataset.request[target].push({
        id: createUuid(),
        key,
        value: "",
        enabled: true,
      });
    });
  }

  function removeEntry(target: RuntimeDatasetEntryTarget, entryId: string): void {
    commitDiscrete((dataset) => {
      dataset.request[target] = dataset.request[target].filter((entry) => entry.id !== entryId);
    });
  }

  useEffect(() => {
    coordinator.cancelActive();
    const datasets = params.datasets;
    const current = selectedDatasetIdRef.current;
    if (current && datasets.some((dataset) => dataset.id === current)) return;
    const next = datasets[0]?.id ?? null;
    selectedDatasetIdRef.current = next;
    setSelectedDatasetId(next);
  }, [coordinator, params.datasets, params.datasetsRevision]);

  useEffect(() => {
    if (!params.enabled) coordinator.cancelActive();
  }, [coordinator, params.enabled]);

  useEffect(
    () => () => {
      coordinator.cancelActive();
    },
    [coordinator],
  );

  const selectedDraft: RuntimeDatasetDraft | null = selectedDataset
    ? {
        id: selectedDataset.id,
        name: name.value,
        enabled: selectedDataset.enabled,
        method: selectedDataset.request.method,
        url: url.value,
        query: selectedDataset.request.query.map(createDraftEntry),
        headers: selectedDataset.request.headers.map(createDraftEntry),
        bodyJson: bodyJson.value,
        includeRequiredKeys: selectedDataset.request.includeRequiredKeys,
        requiredKeysParamName: requiredKeysParamName.value,
        intervalMs: intervalMs.value,
        timeoutMs: timeoutMs.value,
        mappingMode: selectedDataset.mapping.mode,
        objectPath: objectPath.value,
        arrayPath: arrayPath.value,
        keyField: keyField.value,
        valueField: valueField.value,
      }
    : null;

  return {
    selectedDatasetId,
    selectedDataset,
    selectedDraft,
    cancelActiveDraft: coordinator.cancelActive,
    selectDataset,
    addDataset,
    duplicateSelectedDataset,
    removeSelectedDataset,
    moveSelectedDataset,
    setDatasetEnabled,
    onFocus: (field: RuntimeDatasetTextDraftField) => sessionFor(field).begin(),
    onInput: (field: RuntimeDatasetTextDraftField, value: string) => sessionFor(field).input(value),
    onBlur: (field: RuntimeDatasetTextDraftField) => sessionFor(field).commit(),
    onKeyDown: (field: RuntimeDatasetTextDraftField, event: React.KeyboardEvent<HTMLElement>) =>
      sessionFor(field).onKeyDown(event),
    onMethodChange: setMethod,
    onMappingModeChange: setMappingMode,
    onIncludeRequiredKeysChange: (includeRequiredKeys: boolean) =>
      commitDiscrete((dataset) => {
        dataset.request.includeRequiredKeys = includeRequiredKeys;
      }),
    addEntry,
    removeEntry,
  };
}

export function useRuntimeDatasetEntryDraft(params: {
  datasetId: string;
  target: RuntimeDatasetEntryTarget;
  entry: ReadonlyRuntimeHttpDatasetEntry;
  enabled: boolean;
  patchDataset: (dataset: RuntimeHttpDataset) => ControlDraftCommitResult;
  resolveFreshDatasets: () => readonly ReadonlyRuntimeHttpDataset[];
}) {
  const controller = useEditorController();
  const coordinator = getEditorControllerControlDraftCoordinator(controller);
  const targetKey = `runtime-dataset:${params.datasetId}:${params.target}:${params.entry.id}`;

  function commitField(
    field: RuntimeDatasetEntryTextField,
    value: string,
  ): ControlDraftCommitResult {
    const dataset = findDataset(params.resolveFreshDatasets(), params.datasetId);
    if (!dataset) return NO_OP_RESULT;
    const next = cloneDataset(dataset);
    const entry = next.request[params.target].find((item) => item.id === params.entry.id);
    if (!entry) return NO_OP_RESULT;
    entry[field] = value;
    return params.patchDataset(next);
  }

  const key = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.entry.key",
    enabled: params.enabled,
    canonicalValue: params.entry.key,
    commit: (value) => commitField("key", value),
  });
  const value = useControlDraftSession({
    targetKey,
    fieldKey: "runtime-dataset.entry.value",
    enabled: params.enabled,
    canonicalValue: params.entry.value,
    commit: (nextValue) => commitField("value", nextValue),
  });

  function sessionFor(field: RuntimeDatasetEntryTextField) {
    return field === "key" ? key : value;
  }

  function setEnabled(enabled: boolean): ControlDraftCommitResult {
    if (!params.enabled) return NO_OP_RESULT;
    coordinator.cancelActive();
    const dataset = findDataset(params.resolveFreshDatasets(), params.datasetId);
    if (!dataset) return NO_OP_RESULT;
    const next = cloneDataset(dataset);
    const entry = next.request[params.target].find((item) => item.id === params.entry.id);
    if (!entry) return NO_OP_RESULT;
    entry.enabled = enabled;
    return params.patchDataset(next);
  }

  return {
    draft: {
      id: params.entry.id,
      key: key.value,
      value: value.value,
      enabled: params.entry.enabled,
    } satisfies RuntimeDatasetDraftEntry,
    onFocus: (field: RuntimeDatasetEntryTextField) => sessionFor(field).begin(),
    onInput: (field: RuntimeDatasetEntryTextField, nextValue: string) =>
      sessionFor(field).input(nextValue),
    onBlur: (field: RuntimeDatasetEntryTextField) => sessionFor(field).commit(),
    onKeyDown: (
      field: RuntimeDatasetEntryTextField,
      event: React.KeyboardEvent<HTMLInputElement>,
    ) => sessionFor(field).onKeyDown(event),
    onEnabledChange: setEnabled,
  };
}
