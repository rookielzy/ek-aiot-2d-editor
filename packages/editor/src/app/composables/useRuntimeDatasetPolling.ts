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

  const enabledDatasets = computed(() =>
    params.datasets.value.filter((dataset) => dataset.enabled),
  );

  function clearRuntimeState(): void {
    values.value = {};
    conflicts.value = [];
    lastError.value = null;
  }

  function stopConnector(): void {
    connector?.stop();
    connector = null;
    running.value = false;
    clearRuntimeState();
  }

  function start(): void {
    stopConnector();

    if (!params.enabled.value || enabledDatasets.value.length === 0) return;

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

    connector = createRuntimeHttpDatasetConnector({
      datasets: params.datasets.value,
      keys: params.requiredKeys.value,
      variables: params.variables.value,
      minFlushIntervalMs: params.minFlushIntervalMs,
      fetch: fetcher,
      onUpdate: (nextValues) => {
        values.value = nextValues;
      },
      onConflict: (nextConflicts) => {
        conflicts.value = nextConflicts;
        params.onConflict?.(nextConflicts);
      },
      onError: (error) => {
        lastError.value = error;
        params.onError?.(error);
      },
    });
    connector.start();
    running.value = true;
  }

  const stopConfigWatch = watch(
    [params.enabled, params.datasets, params.requiredKeys, params.variables],
    () => {
      start();
    },
    { deep: true, immediate: true },
  );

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
