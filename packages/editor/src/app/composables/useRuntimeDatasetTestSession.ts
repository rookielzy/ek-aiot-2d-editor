import { computed, onScopeDispose, reactive, ref, watch, type ComputedRef } from "vue";

import {
  buildRuntimeDatasetFetchRequest,
  extractRuntimeDatasetPlaceholders,
  findRuntimeDatasetKeyConflicts,
  mapRuntimeDatasetResponse,
  mergeRuntimeDatasetBindingValues,
} from "@ek-aiot/2d-editor-core";
import type {
  DeepReadonly,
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

type ReadonlyRuntimeHttpDataset = DeepReadonly<RuntimeHttpDataset>;

function collectDatasetPlaceholders(dataset: ReadonlyRuntimeHttpDataset): string[] {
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

function cloneRuntimeDataset(dataset: ReadonlyRuntimeHttpDataset): RuntimeHttpDataset {
  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    request: {
      method: dataset.request.method,
      url: dataset.request.url,
      query: dataset.request.query.map((entry) => ({ ...entry })),
      headers: dataset.request.headers.map((entry) => ({ ...entry })),
      bodyJson: dataset.request.bodyJson,
      includeRequiredKeys: dataset.request.includeRequiredKeys,
      requiredKeysParamName: dataset.request.requiredKeysParamName,
      intervalMs: dataset.request.intervalMs,
      timeoutMs: dataset.request.timeoutMs,
    },
    mapping: { ...dataset.mapping },
  };
}

export function useRuntimeDatasetTestSession(params: {
  datasets: ComputedRef<readonly ReadonlyRuntimeHttpDataset[]>;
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
  const signatures = new Map<string, string>();
  const timeoutByController = new Map<AbortController, number>();

  function isCurrentController(datasetId: string, controller: AbortController): boolean {
    return controllerByDatasetId.get(datasetId) === controller;
  }

  function releaseController(datasetId: string, controller: AbortController): void {
    const timeout = timeoutByController.get(controller);
    if (timeout !== undefined) window.clearTimeout(timeout);
    timeoutByController.delete(controller);
    if (isCurrentController(datasetId, controller)) controllerByDatasetId.delete(datasetId);
  }

  function abortController(datasetId: string): void {
    const controller = controllerByDatasetId.get(datasetId);
    if (!controller) return;
    controller.abort();
    releaseController(datasetId, controller);
  }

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
      const signature = JSON.stringify({ request: dataset.request, mapping: dataset.mapping });
      if (signatures.get(dataset.id) !== signature) {
        abortController(dataset.id);
        resultByDatasetId[dataset.id] = createIdleResult();
      }
      signatures.set(dataset.id, signature);
    }

    for (const id of Object.keys(resultByDatasetId)) {
      if (ids.has(id)) continue;
      signatures.delete(id);
      delete resultByDatasetId[id];
      abortController(id);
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

  function cancelPendingTests(): void {
    for (const id of [...controllerByDatasetId.keys()]) clearResult(id);
  }

  function clearResult(datasetId: string): void {
    abortController(datasetId);
    resultByDatasetId[datasetId] = createIdleResult();
  }

  function clearAllResults(): void {
    for (const datasetId of [...controllerByDatasetId.keys()]) abortController(datasetId);
    for (const dataset of params.datasets.value) resultByDatasetId[dataset.id] = createIdleResult();
  }

  async function testDataset(dataset: ReadonlyRuntimeHttpDataset): Promise<void> {
    abortController(dataset.id);
    const fetcher = params.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetcher) {
      resultByDatasetId[dataset.id] = {
        status: "error",
        error: { kind: "network", message: "Fetch API is unavailable" },
      };
      return;
    }

    const controller = new AbortController();
    controllerByDatasetId.set(dataset.id, controller);

    resultByDatasetId[dataset.id] = { status: "loading" };

    const runtimeDataset = cloneRuntimeDataset(dataset);
    const request = buildRuntimeDatasetFetchRequest({
      dataset: runtimeDataset,
      variables: variables.value,
      keys: params.requiredKeys.value,
      signal: controller.signal,
    });

    if (!request.ok) {
      if (isCurrentController(dataset.id, controller)) {
        resultByDatasetId[dataset.id] = {
          status: "error",
          error: buildRequestError(request.error),
        };
      }
      releaseController(dataset.id, controller);
      return;
    }

    resultByDatasetId[dataset.id] = { status: "loading", requestUrl: request.request.url };
    const timeout = window.setTimeout(() => {
      if (!isCurrentController(dataset.id, controller)) return;
      resultByDatasetId[dataset.id] = {
        status: "error",
        requestUrl: request.request.url,
        error: {
          kind: "network",
          message: `Request timed out after ${runtimeDataset.request.timeoutMs}ms`,
        },
      };
      releaseController(dataset.id, controller);
      controller.abort();
    }, runtimeDataset.request.timeoutMs);
    timeoutByController.set(controller, timeout);

    try {
      const response = await fetcher(request.request.url, request.request.init);
      if (!isCurrentController(dataset.id, controller)) return;
      const rawText = await response.text();
      if (!isCurrentController(dataset.id, controller)) return;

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

      const mapped = mapRuntimeDatasetResponse({ dataset: runtimeDataset, text: rawText });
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
      if (!isCurrentController(dataset.id, controller)) return;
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
      releaseController(dataset.id, controller);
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
    { immediate: true, deep: true, flush: "sync" },
  );
  onScopeDispose(clearAllResults);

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
    cancelPendingTests,
    clearResult,
    clearAllResults,
    testDataset,
    testActiveDataset,
  };
}
