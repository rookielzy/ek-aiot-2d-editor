import {
  buildRuntimeDatasetFetchRequest,
  extractRuntimeDatasetPlaceholders,
  findRuntimeDatasetKeyConflicts,
  mapRuntimeDatasetResponse,
  mergeRuntimeDatasetBindingValues,
  type BindingValues,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetMappedValues,
  type RuntimeDatasetRequestBuildError,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDataset,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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

function stringifyDatasets(datasets: readonly RuntimeHttpDataset[]): string {
  return JSON.stringify(datasets);
}

export function useRuntimeDatasetTestSession(params: {
  datasets: readonly RuntimeHttpDataset[];
  datasetsRevision: number;
  requiredKeys: readonly string[];
  variables?: RuntimeDatasetVariableValues;
  setVariable?: (name: string, value: string) => void;
  fetch?: RuntimeDatasetFetch;
}) {
  const [localVariables, setLocalVariables] = useState<Record<string, string>>({});
  const [resultByDatasetId, setResultByDatasetId] = useState<
    Record<string, RuntimeDatasetTestResult>
  >({});
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);

  const controllersRef = useRef(new Map<string, AbortController>());
  const timeoutByController = useRef(new Map<AbortController, ReturnType<typeof setTimeout>>());
  const signaturesRef = useRef(new Map<string, string>());
  const activeDatasetIdRef = useRef(activeDatasetId);
  activeDatasetIdRef.current = activeDatasetId;

  const datasetsSignature = useMemo(
    () => stringifyDatasets(params.datasets),
    [params.datasets, params.datasetsRevision],
  );
  const variables = params.variables ?? localVariables;

  const placeholderNamesByDatasetId = useMemo(() => {
    const next: Record<string, string[]> = {};
    for (const dataset of params.datasets) {
      next[dataset.id] = collectDatasetPlaceholders(dataset);
    }
    return next;
  }, [params.datasets, datasetsSignature]);

  const placeholderNames = useMemo(() => {
    const out = new Set<string>();
    for (const names of Object.values(placeholderNamesByDatasetId)) {
      for (const name of names) out.add(name);
    }
    return [...out].sort((a, b) => a.localeCompare(b));
  }, [placeholderNamesByDatasetId]);

  const mappedValues = useMemo<RuntimeDatasetMappedValues[]>(() => {
    const out: RuntimeDatasetMappedValues[] = [];
    for (const dataset of params.datasets) {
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
  }, [params.datasets, datasetsSignature, resultByDatasetId]);

  const conflicts = useMemo<RuntimeDatasetKeyConflict[]>(
    () => findRuntimeDatasetKeyConflicts(mappedValues),
    [mappedValues],
  );
  const mergedValues = useMemo<BindingValues>(
    () => mergeRuntimeDatasetBindingValues(mappedValues),
    [mappedValues],
  );
  const hasRunningTest = useMemo(
    () => Object.values(resultByDatasetId).some((result) => result.status === "loading"),
    [resultByDatasetId],
  );

  function setVariable(name: string, value: string): void {
    if (params.setVariable) {
      params.setVariable(name, value);
      return;
    }
    setLocalVariables((current) => ({ ...current, [name]: value }));
  }

  function isCurrentController(datasetId: string, controller: AbortController): boolean {
    return controllersRef.current.get(datasetId) === controller;
  }

  function releaseController(datasetId: string, controller: AbortController): void {
    const timeout = timeoutByController.current.get(controller);
    if (timeout !== undefined) globalThis.clearTimeout(timeout);
    timeoutByController.current.delete(controller);
    if (isCurrentController(datasetId, controller)) controllersRef.current.delete(datasetId);
  }

  function abortController(datasetId: string): void {
    const controller = controllersRef.current.get(datasetId);
    if (!controller) return;
    releaseController(datasetId, controller);
    controller.abort();
  }

  function cancelPendingTests(): void {
    const ids = [...controllersRef.current.keys()];
    for (const id of ids) abortController(id);
    setResultByDatasetId((current) => {
      const next = { ...current };
      for (const id of ids) next[id] = createIdleResult();
      return next;
    });
  }

  function clearResult(datasetId: string): void {
    abortController(datasetId);
    setResultByDatasetId((current) => ({ ...current, [datasetId]: createIdleResult() }));
  }

  function clearAllResults(): void {
    for (const id of [...controllersRef.current.keys()]) abortController(id);
    setResultByDatasetId(
      Object.fromEntries(params.datasets.map((dataset) => [dataset.id, createIdleResult()])),
    );
  }

  async function testDataset(canonicalDataset: RuntimeHttpDataset): Promise<void> {
    const dataset = structuredClone(canonicalDataset);
    abortController(dataset.id);
    const fetcher = params.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetcher) {
      setResultByDatasetId((current) => ({
        ...current,
        [dataset.id]: {
          status: "error",
          error: { kind: "network", message: "Fetch API is unavailable" },
        },
      }));
      return;
    }

    const controller = new AbortController();
    controllersRef.current.set(dataset.id, controller);

    setResultByDatasetId((current) => ({ ...current, [dataset.id]: { status: "loading" } }));

    const request = buildRuntimeDatasetFetchRequest({
      dataset,
      variables,
      keys: params.requiredKeys,
      signal: controller.signal,
    });

    if (!request.ok) {
      setResultByDatasetId((current) => ({
        ...current,
        [dataset.id]: { status: "error", error: buildRequestError(request.error) },
      }));
      releaseController(dataset.id, controller);
      return;
    }

    setResultByDatasetId((current) => ({
      ...current,
      [dataset.id]: { status: "loading", requestUrl: request.request.url },
    }));
    const timeout = globalThis.setTimeout(() => {
      if (!isCurrentController(dataset.id, controller)) return;
      setResultByDatasetId((current) => ({
        ...current,
        [dataset.id]: {
          status: "error",
          requestUrl: request.request.url,
          error: {
            kind: "network",
            message: `Request timed out after ${dataset.request.timeoutMs}ms`,
          },
        },
      }));
      releaseController(dataset.id, controller);
      controller.abort();
    }, dataset.request.timeoutMs);
    timeoutByController.current.set(controller, timeout);

    try {
      const response = await fetcher(request.request.url, request.request.init);
      if (!isCurrentController(dataset.id, controller)) return;
      const rawText = await response.text();
      if (!isCurrentController(dataset.id, controller)) return;

      if (!response.ok) {
        setResultByDatasetId((current) => ({
          ...current,
          [dataset.id]: {
            status: "error",
            requestUrl: request.request.url,
            rawText,
            error: {
              kind: "http",
              status: response.status,
              message: `HTTP ${response.status}`,
            },
          },
        }));
        return;
      }

      const mapped = mapRuntimeDatasetResponse({ dataset, text: rawText });
      if (!mapped.ok) {
        setResultByDatasetId((current) => ({
          ...current,
          [dataset.id]: {
            status: "error",
            requestUrl: request.request.url,
            rawText,
            error: {
              kind: "mapping",
              path: mapped.error.path,
              message: mapped.error.message,
            },
          },
        }));
        return;
      }

      setResultByDatasetId((current) => ({
        ...current,
        [dataset.id]: {
          status: "success",
          requestUrl: request.request.url,
          rawText,
          values: mapped.values,
        },
      }));
    } catch (error) {
      if (!isCurrentController(dataset.id, controller)) return;
      const aborted = controller.signal.aborted;
      setResultByDatasetId((current) => ({
        ...current,
        [dataset.id]: {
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
        },
      }));
    } finally {
      releaseController(dataset.id, controller);
    }
  }

  async function testActiveDataset(): Promise<void> {
    const dataset = params.datasets.find((item) => item.id === activeDatasetIdRef.current);
    if (!dataset) return;
    await testDataset(dataset);
  }

  useLayoutEffect(() => {
    const ids = new Set(params.datasets.map((dataset) => dataset.id));
    setActiveDatasetId((current) => {
      if (current && ids.has(current)) return current;
      return params.datasets[0]?.id ?? null;
    });

    const changedIds = new Set<string>();
    for (const dataset of params.datasets) {
      const signature = JSON.stringify({ request: dataset.request, mapping: dataset.mapping });
      if (signaturesRef.current.get(dataset.id) !== signature) {
        changedIds.add(dataset.id);
        abortController(dataset.id);
      }
      signaturesRef.current.set(dataset.id, signature);
    }
    for (const id of [...signaturesRef.current.keys()]) {
      if (ids.has(id)) continue;
      abortController(id);
      signaturesRef.current.delete(id);
    }
    setResultByDatasetId((current) => {
      const next: Record<string, RuntimeDatasetTestResult> = {};
      for (const dataset of params.datasets) {
        next[dataset.id] = changedIds.has(dataset.id)
          ? createIdleResult()
          : (current[dataset.id] ?? createIdleResult());
      }
      for (const id of Object.keys(current)) {
        if (ids.has(id)) continue;
        abortController(id);
      }
      return next;
    });

    if (params.variables) return;
    setLocalVariables((current) => {
      const next: Record<string, string> = {};
      for (const [name, value] of Object.entries(current)) {
        if (placeholderNames.includes(name)) next[name] = value;
      }
      return next;
    });
  }, [params.datasets, datasetsSignature, placeholderNames, params.variables]);

  useEffect(() => {
    return () => {
      for (const id of [...controllersRef.current.keys()]) abortController(id);
    };
  }, []);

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
    setActiveDatasetId,
    setVariable,
    cancelPendingTests,
    clearResult,
    clearAllResults,
    testDataset,
    testActiveDataset,
  };
}
