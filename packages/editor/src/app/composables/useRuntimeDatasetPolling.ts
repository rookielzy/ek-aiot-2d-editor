import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";

import {
  createRuntimeHttpDatasetConnector,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDatasetConnector,
  type RuntimeHttpDatasetConnectorError,
} from "@ek-aiot/2d-editor-core";

import type { BindingValues } from "../../types/runtime";
import type { RuntimeHttpDataset } from "../../types/schema";
import { createRuntimeDatasetPollingSignature } from "./runtimeDatasetPollingSignature";

type RuntimeDatasetFetch = typeof fetch;

export interface RuntimeDatasetPollingState {
  values: Ref<BindingValues>;
  conflicts: Ref<RuntimeDatasetKeyConflict[]>;
  lastError: Ref<RuntimeHttpDatasetConnectorError | null>;
  running: Ref<boolean>;
  stop: () => void;
}

export function useRuntimeDatasetPolling(params: {
  enabled: ComputedRef<boolean>;
  datasets: ComputedRef<readonly RuntimeHttpDataset[]>;
  requiredKeys: ComputedRef<readonly string[]>;
  variables: ComputedRef<RuntimeDatasetVariableValues>;
  fetch?: RuntimeDatasetFetch;
  minFlushIntervalMs?: number;
  onError?: (error: RuntimeHttpDatasetConnectorError) => void;
  onConflict?: (conflicts: RuntimeDatasetKeyConflict[]) => void;
}): RuntimeDatasetPollingState {
  const values = ref<BindingValues>({});
  const conflicts = ref<RuntimeDatasetKeyConflict[]>([]);
  const lastError = ref<RuntimeHttpDatasetConnectorError | null>(null);
  const running = ref(false);

  let connector: RuntimeHttpDatasetConnector | null = null;
  let generation = 0;

  function clearRuntimeState(): void {
    if (Object.keys(values.value).length > 0) values.value = {};
    if (conflicts.value.length > 0) conflicts.value = [];
    if (lastError.value) lastError.value = null;
  }

  function stopConnector(): void {
    generation += 1;
    connector?.stop();
    connector = null;
    if (running.value) running.value = false;
    clearRuntimeState();
  }

  function start(): void {
    stopConnector();

    if (!params.enabled.value || !params.datasets.value.some((dataset) => dataset.enabled)) return;

    const fetcher = params.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetcher) {
      lastError.value = {
        kind: "network",
        datasetId: "",
        datasetName: "",
        message: "Fetch API is unavailable",
      };
      params.onError?.(lastError.value);
      return;
    }

    const connectorGeneration = generation;
    connector = createRuntimeHttpDatasetConnector({
      datasets: params.datasets.value,
      keys: params.requiredKeys.value,
      variables: params.variables.value,
      minFlushIntervalMs: params.minFlushIntervalMs,
      fetch: fetcher,
      onUpdate: (nextValues) => {
        if (connectorGeneration !== generation) return;
        values.value = nextValues;
      },
      onConflict: (nextConflicts) => {
        if (connectorGeneration !== generation) return;
        conflicts.value = nextConflicts;
        params.onConflict?.(nextConflicts);
      },
      onError: (error) => {
        if (connectorGeneration !== generation) return;
        lastError.value = error;
        params.onError?.(error);
      },
    });
    connector.start();
    running.value = true;
  }

  const pollingSignature = computed(() =>
    createRuntimeDatasetPollingSignature({
      enabled: params.enabled.value,
      datasets: params.datasets.value,
      requiredKeys: params.requiredKeys.value,
      variables: params.variables.value,
    }),
  );

  const stopConfigWatch = watch(pollingSignature, start, { immediate: true });

  function stop(): void {
    stopConfigWatch();
    stopConnector();
  }

  if (getCurrentScope()) onScopeDispose(stop);

  return {
    values,
    conflicts,
    lastError,
    running,
    stop,
  };
}
