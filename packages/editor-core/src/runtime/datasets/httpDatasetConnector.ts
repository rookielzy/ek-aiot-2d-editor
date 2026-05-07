import type { BindingValues } from "../../types/runtime";
import type { RuntimeHttpDataset } from "../../types/schema";
import {
  findRuntimeDatasetKeyConflicts,
  mergeRuntimeDatasetBindingValues,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetMappedValues,
} from "./conflicts";
import {
  buildRuntimeDatasetFetchRequest,
  type RuntimeDatasetRequestBuildError,
} from "./httpRequest";
import { mapRuntimeDatasetResponse, type RuntimeDatasetMappingError } from "./mapping";
import type { RuntimeDatasetVariableValues } from "./placeholders";

export type RuntimeHttpDatasetConnectorError =
  | {
      kind: "request";
      datasetId: string;
      datasetName: string;
      error: RuntimeDatasetRequestBuildError;
    }
  | { kind: "network"; datasetId: string; datasetName: string; message: string }
  | { kind: "http"; datasetId: string; datasetName: string; status: number; message: string }
  | { kind: "mapping"; datasetId: string; datasetName: string; error: RuntimeDatasetMappingError };

export interface RuntimeHttpDatasetConnector {
  start: () => void;
  stop: () => void;
  setKeys: (keys?: readonly string[]) => void;
  setVariables: (variables?: RuntimeDatasetVariableValues) => void;
  setDatasets: (datasets: readonly RuntimeHttpDataset[]) => void;
}

export interface RuntimeHttpDatasetConnectorOptions {
  datasets: readonly RuntimeHttpDataset[];
  keys?: readonly string[];
  variables?: RuntimeDatasetVariableValues;
  minFlushIntervalMs?: number;
  fetch?: typeof fetch;
  onUpdate: (values: BindingValues) => void;
  onError?: (error: RuntimeHttpDatasetConnectorError) => void;
  onConflict?: (conflicts: RuntimeDatasetKeyConflict[]) => void;
}

interface DatasetRuntimeState {
  timer: ReturnType<typeof setTimeout> | null;
  abort: AbortController | null;
  inFlight: boolean;
  current: BindingValues;
}

function resolveNonNegativeFiniteNumber(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function cloneDatasets(datasets: readonly RuntimeHttpDataset[]): RuntimeHttpDataset[] {
  return datasets.map((dataset) => ({
    ...dataset,
    request: {
      ...dataset.request,
      query: dataset.request.query.map((entry) => ({ ...entry })),
      headers: dataset.request.headers.map((entry) => ({ ...entry })),
    },
    mapping: { ...dataset.mapping },
  }));
}

export function createRuntimeHttpDatasetConnector(
  options: RuntimeHttpDatasetConnectorOptions,
): RuntimeHttpDatasetConnector {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const minFlushIntervalMs = resolveNonNegativeFiniteNumber(options.minFlushIntervalMs, 200);

  let datasets = cloneDatasets(options.datasets);
  let keys = options.keys;
  let variables = options.variables ?? {};

  let running = false;
  let runId = 0;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFlushAt = 0;
  let dirty = false;

  const stateByDatasetId = new Map<string, DatasetRuntimeState>();

  function getDatasetState(datasetId: string): DatasetRuntimeState {
    const existing = stateByDatasetId.get(datasetId);
    if (existing) return existing;
    const state: DatasetRuntimeState = {
      timer: null,
      abort: null,
      inFlight: false,
      current: {},
    };
    stateByDatasetId.set(datasetId, state);
    return state;
  }

  function isActive(targetRunId: number): boolean {
    return running && runId === targetRunId;
  }

  function clearDatasetTimer(state: DatasetRuntimeState): void {
    if (state.timer) clearTimeout(state.timer);
    state.timer = null;
  }

  function clearFlushTimer(): void {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
  }

  function scheduleDataset(
    dataset: RuntimeHttpDataset,
    targetRunId: number,
    delayMs: number,
  ): void {
    if (!isActive(targetRunId) || !dataset.enabled) return;
    const state = getDatasetState(dataset.id);
    clearDatasetTimer(state);
    state.timer = setTimeout(
      () => {
        state.timer = null;
        void tick(dataset, targetRunId);
      },
      Math.max(0, delayMs),
    );
  }

  function collectMappedValues(): RuntimeDatasetMappedValues[] {
    const mapped: RuntimeDatasetMappedValues[] = [];
    for (const dataset of datasets) {
      if (!dataset.enabled) continue;
      const state = stateByDatasetId.get(dataset.id);
      if (!state) continue;
      mapped.push({
        datasetId: dataset.id,
        datasetName: dataset.name,
        values: state.current,
      });
    }
    return mapped;
  }

  function flushNow(targetRunId: number): void {
    if (!isActive(targetRunId) || !dirty) return;
    dirty = false;
    lastFlushAt = Date.now();

    const mapped = collectMappedValues();
    options.onConflict?.(findRuntimeDatasetKeyConflicts(mapped));
    options.onUpdate(mergeRuntimeDatasetBindingValues(mapped));
  }

  function scheduleFlush(targetRunId: number): void {
    if (!isActive(targetRunId)) return;
    dirty = true;

    const now = Date.now();
    const elapsed = now - lastFlushAt;
    if (elapsed >= minFlushIntervalMs && flushTimer === null) {
      flushNow(targetRunId);
      return;
    }

    if (flushTimer !== null) return;
    flushTimer = setTimeout(
      () => {
        flushTimer = null;
        flushNow(targetRunId);
      },
      Math.max(0, minFlushIntervalMs - elapsed),
    );
  }

  function emitError(error: RuntimeHttpDatasetConnectorError): void {
    options.onError?.(error);
  }

  async function tick(dataset: RuntimeHttpDataset, targetRunId: number): Promise<void> {
    if (!isActive(targetRunId) || !dataset.enabled) return;
    const state = getDatasetState(dataset.id);
    if (state.inFlight) return;

    const controller = new AbortController();
    state.inFlight = true;
    state.abort = controller;
    let timeout: ReturnType<typeof setTimeout> | null = null;

    try {
      const request = buildRuntimeDatasetFetchRequest({
        dataset,
        variables,
        keys,
        signal: controller.signal,
      });
      if (!request.ok) {
        emitError({
          kind: "request",
          datasetId: dataset.id,
          datasetName: dataset.name,
          error: request.error,
        });
        return;
      }

      timeout = setTimeout(() => controller.abort(), dataset.request.timeoutMs);
      const response = await fetcher(request.request.url, request.request.init);
      clearTimeout(timeout);
      timeout = null;

      if (!isActive(targetRunId)) return;

      if (!response.ok) {
        emitError({
          kind: "http",
          datasetId: dataset.id,
          datasetName: dataset.name,
          status: response.status,
          message: `HTTP error: ${response.status}`,
        });
        return;
      }

      const text = await response.text();
      if (!isActive(targetRunId)) return;

      const mapped = mapRuntimeDatasetResponse({
        dataset,
        text,
        currentValues: state.current,
      });
      if (!mapped.ok) {
        emitError({
          kind: "mapping",
          datasetId: dataset.id,
          datasetName: dataset.name,
          error: mapped.error,
        });
        return;
      }

      state.current = mapped.values;
      scheduleFlush(targetRunId);
    } catch (error) {
      if (!isActive(targetRunId)) return;
      emitError({
        kind: "network",
        datasetId: dataset.id,
        datasetName: dataset.name,
        message:
          error instanceof Error
            ? error.message
            : typeof error === "string" && error.length > 0
              ? error
              : "Network error",
      });
    } finally {
      if (timeout) clearTimeout(timeout);
      if (state.abort === controller) state.abort = null;
      state.inFlight = false;
      if (isActive(targetRunId)) scheduleDataset(dataset, targetRunId, dataset.request.intervalMs);
    }
  }

  function start(): void {
    if (running) return;
    running = true;
    const targetRunId = runId;
    for (const dataset of datasets) scheduleDataset(dataset, targetRunId, 0);
  }

  function stop(): void {
    if (!running) return;
    running = false;
    runId += 1;
    clearFlushTimer();
    for (const state of stateByDatasetId.values()) {
      clearDatasetTimer(state);
      state.abort?.abort();
      state.abort = null;
      state.inFlight = false;
    }
  }

  function setKeys(nextKeys?: readonly string[]): void {
    keys = nextKeys;
  }

  function setVariables(nextVariables?: RuntimeDatasetVariableValues): void {
    variables = nextVariables ?? {};
  }

  function setDatasets(nextDatasets: readonly RuntimeHttpDataset[]): void {
    datasets = cloneDatasets(nextDatasets);
    const ids = new Set(datasets.map((dataset) => dataset.id));
    for (const [id, state] of stateByDatasetId) {
      if (ids.has(id)) continue;
      clearDatasetTimer(state);
      state.abort?.abort();
      stateByDatasetId.delete(id);
    }
    if (running) {
      const targetRunId = runId;
      for (const dataset of datasets) scheduleDataset(dataset, targetRunId, 0);
    }
  }

  return {
    start,
    stop,
    setKeys,
    setVariables,
    setDatasets,
  };
}
