import { computed, reactive, ref, watch, type ComputedRef } from "vue";

import {
  buildRuntimeDatasetFetchRequest,
  extractRuntimeDatasetPlaceholders,
  findRuntimeDatasetKeyConflicts,
  mapRuntimeDatasetResponse,
  mergeRuntimeDatasetBindingValues,
} from "@ek-aiot/2d-editor-core";
import type {
  RuntimeDatasetKeyConflict,
  RuntimeDatasetMappedValues,
  RuntimeDatasetRequestBuildError,
  RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor-core";

import type { BindingValues } from "../../types/runtime";
import type { RuntimeHttpDataset } from "../../types/schema";

export type RuntimeDatasetTestStatus = "idle" | "loading" | "success" | "error";
export type RuntimeDatasetTestErrorKind = "request" | "network" | "http" | "mapping";

export interface RuntimeDatasetTestError {
  kind: RuntimeDatasetTestErrorKind;
  message: string;
  path?: string;
  status?: number;
}

export interface RuntimeDatasetTestResult {
  status: RuntimeDatasetTestStatus;
  requestUrl?: string;
  rawText?: string;
  values?: BindingValues;
  error?: RuntimeDatasetTestError;
}

type RuntimeDatasetFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function collectDatasetPlaceholders(dataset: RuntimeHttpDataset): string[] {
  const out = new Set<string>();

  for (const name of extractRuntimeDatasetPlaceholders(dataset.request.url)) out.add(name);
  for (const entry of dataset.request.query) {
    for (const name of extractRuntimeDatasetPlaceholders(entry.value)) out.add(name);
  }
  for (const entry of dataset.request.headers) {
    for (const name of extractRuntimeDatasetPlaceholders(entry.value)) out.add(name);
  }
  if (typeof dataset.request.bodyJson === "string") {
    for (const name of extractRuntimeDatasetPlaceholders(dataset.request.bodyJson)) out.add(name);
  }

  return [...out].sort((a, b) => a.localeCompare(b));
}

function buildRequestError(error: RuntimeDatasetRequestBuildError): RuntimeDatasetTestError {
  return {
    kind: "request",
    message: error.message,
    path: error.path,
  };
}

function createIdleResult(): RuntimeDatasetTestResult {
  return { status: "idle" };
}

export function useRuntimeDatasetTestSession(params: {
  datasets: ComputedRef<readonly RuntimeHttpDataset[]>;
  requiredKeys: ComputedRef<readonly string[]>;
  variables?: ComputedRef<RuntimeDatasetVariableValues>;
  setVariable?: (name: string, value: string) => void;
  fetch?: RuntimeDatasetFetch;
}) {
  const localVariables = reactive<Record<string, string>>({});
  const variables = computed<RuntimeDatasetVariableValues>(
    () => params.variables?.value ?? localVariables,
  );
  const resultByDatasetId = reactive<Record<string, RuntimeDatasetTestResult>>({});
  const controllerByDatasetId = new Map<string, AbortController>();

  const placeholderNamesByDatasetId = computed(() => {
    const next: Record<string, string[]> = {};
    for (const dataset of params.datasets.value) {
      next[dataset.id] = collectDatasetPlaceholders(dataset);
    }
    return next;
  });

  const placeholderNames = computed(() => {
    const out = new Set<string>();
    for (const names of Object.values(placeholderNamesByDatasetId.value)) {
      for (const name of names) out.add(name);
    }
    return [...out].sort((a, b) => a.localeCompare(b));
  });

  const mappedValues = computed<RuntimeDatasetMappedValues[]>(() => {
    const out: RuntimeDatasetMappedValues[] = [];
    for (const dataset of params.datasets.value) {
      if (!dataset.enabled) continue;
      const result = resultByDatasetId[dataset.id];
      if (!result || result.status !== "success" || !result.values) continue;
      out.push({
        datasetId: dataset.id,
        datasetName: dataset.name,
        values: result.values,
      });
    }
    return out;
  });

  const conflicts = computed<RuntimeDatasetKeyConflict[]>(() =>
    findRuntimeDatasetKeyConflicts(mappedValues.value),
  );
  const mergedValues = computed<BindingValues>(() =>
    mergeRuntimeDatasetBindingValues(mappedValues.value),
  );
  const hasRunningTest = computed(() =>
    Object.values(resultByDatasetId).some((result) => result.status === "loading"),
  );

  function syncStateToDatasets(): void {
    const ids = new Set(params.datasets.value.map((dataset) => dataset.id));
    for (const dataset of params.datasets.value) {
      resultByDatasetId[dataset.id] = resultByDatasetId[dataset.id] ?? createIdleResult();
    }

    for (const id of Object.keys(resultByDatasetId)) {
      if (ids.has(id)) continue;
      delete resultByDatasetId[id];
      controllerByDatasetId.get(id)?.abort();
      controllerByDatasetId.delete(id);
    }

    if (params.variables) return;
    for (const name of Object.keys(localVariables)) {
      if (placeholderNames.value.includes(name)) continue;
      delete localVariables[name];
    }
  }

  function setVariable(name: string, value: string): void {
    if (params.setVariable) {
      params.setVariable(name, value);
      return;
    }
    localVariables[name] = value;
  }

  function clearResult(datasetId: string): void {
    controllerByDatasetId.get(datasetId)?.abort();
    controllerByDatasetId.delete(datasetId);
    resultByDatasetId[datasetId] = createIdleResult();
  }

  function clearAllResults(): void {
    for (const controller of controllerByDatasetId.values()) controller.abort();
    controllerByDatasetId.clear();
    for (const dataset of params.datasets.value) resultByDatasetId[dataset.id] = createIdleResult();
  }

  async function testDataset(dataset: RuntimeHttpDataset): Promise<void> {
    const fetcher = params.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetcher) {
      resultByDatasetId[dataset.id] = {
        status: "error",
        error: { kind: "network", message: "Fetch API is unavailable" },
      };
      return;
    }

    controllerByDatasetId.get(dataset.id)?.abort();
    const controller = new AbortController();
    controllerByDatasetId.set(dataset.id, controller);

    resultByDatasetId[dataset.id] = { status: "loading" };

    const request = buildRuntimeDatasetFetchRequest({
      dataset,
      variables: variables.value,
      keys: params.requiredKeys.value,
      signal: controller.signal,
    });

    if (!request.ok) {
      resultByDatasetId[dataset.id] = { status: "error", error: buildRequestError(request.error) };
      controllerByDatasetId.delete(dataset.id);
      return;
    }

    const timeout = window.setTimeout(() => controller.abort(), dataset.request.timeoutMs);

    try {
      const response = await fetcher(request.request.url, request.request.init);
      const rawText = await response.text();

      if (!response.ok) {
        resultByDatasetId[dataset.id] = {
          status: "error",
          requestUrl: request.request.url,
          rawText,
          error: {
            kind: "http",
            status: response.status,
            message: `HTTP ${response.status}`,
          },
        };
        return;
      }

      const mapped = mapRuntimeDatasetResponse({ dataset, text: rawText });
      if (!mapped.ok) {
        resultByDatasetId[dataset.id] = {
          status: "error",
          requestUrl: request.request.url,
          rawText,
          error: {
            kind: "mapping",
            path: mapped.error.path,
            message: mapped.error.message,
          },
        };
        return;
      }

      resultByDatasetId[dataset.id] = {
        status: "success",
        requestUrl: request.request.url,
        rawText,
        values: mapped.values,
      };
    } catch (error) {
      const aborted = controller.signal.aborted;
      resultByDatasetId[dataset.id] = {
        status: "error",
        requestUrl: request.request.url,
        error: {
          kind: "network",
          message: aborted
            ? `Request timed out after ${dataset.request.timeoutMs}ms`
            : error instanceof Error
              ? error.message
              : "Network request failed",
        },
      };
    } finally {
      window.clearTimeout(timeout);
      controllerByDatasetId.delete(dataset.id);
    }
  }

  const activeDatasetId = ref<string | null>(null);
  async function testActiveDataset(): Promise<void> {
    const dataset = params.datasets.value.find((item) => item.id === activeDatasetId.value);
    if (!dataset) return;
    await testDataset(dataset);
  }

  watch(
    params.datasets,
    (datasets) => {
      if (
        !activeDatasetId.value ||
        !datasets.some((dataset) => dataset.id === activeDatasetId.value)
      ) {
        activeDatasetId.value = datasets[0]?.id ?? null;
      }
      syncStateToDatasets();
    },
    { immediate: true, deep: true },
  );

  return {
    variables,
    resultByDatasetId,
    placeholderNames,
    placeholderNamesByDatasetId,
    mappedValues,
    conflicts,
    mergedValues,
    hasRunningTest,
    activeDatasetId,
    setVariable,
    clearResult,
    clearAllResults,
    testDataset,
    testActiveDataset,
  };
}
