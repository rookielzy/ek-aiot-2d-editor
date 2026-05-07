import {
  createRuntimeHttpDatasetConnector,
  type BindingValues,
  type RuntimeDatasetKeyConflict,
  type RuntimeDatasetVariableValues,
  type RuntimeHttpDataset,
  type RuntimeHttpDatasetConnector,
  type RuntimeHttpDatasetConnectorError,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useMemo, useRef, useState } from "react";

type RuntimeDatasetFetch = typeof fetch;

export interface RuntimeDatasetPollingState {
  values: BindingValues;
  conflicts: RuntimeDatasetKeyConflict[];
  lastError: RuntimeHttpDatasetConnectorError | null;
  running: boolean;
  stop: () => void;
}

function stringifyDatasets(datasets: readonly RuntimeHttpDataset[]): string {
  return JSON.stringify(datasets);
}

function stringifyVariables(variables: RuntimeDatasetVariableValues): string {
  return JSON.stringify(variables);
}

export function useRuntimeDatasetPolling(params: {
  enabled: boolean;
  datasets: readonly RuntimeHttpDataset[];
  requiredKeys: readonly string[];
  variables: RuntimeDatasetVariableValues;
  fetch?: RuntimeDatasetFetch;
  minFlushIntervalMs?: number;
  onError?: (error: RuntimeHttpDatasetConnectorError) => void;
  onConflict?: (conflicts: RuntimeDatasetKeyConflict[]) => void;
}): RuntimeDatasetPollingState {
  const [values, setValues] = useState<BindingValues>({});
  const [conflicts, setConflicts] = useState<RuntimeDatasetKeyConflict[]>([]);
  const [lastError, setLastError] = useState<RuntimeHttpDatasetConnectorError | null>(null);
  const [running, setRunning] = useState(false);

  const connectorRef = useRef<RuntimeHttpDatasetConnector | null>(null);
  const onErrorRef = useRef(params.onError);
  const onConflictRef = useRef(params.onConflict);
  onErrorRef.current = params.onError;
  onConflictRef.current = params.onConflict;

  const datasetsSignature = useMemo(() => stringifyDatasets(params.datasets), [params.datasets]);
  const requiredKeysSignature = useMemo(
    () => params.requiredKeys.join("\u0000"),
    [params.requiredKeys],
  );
  const variablesSignature = useMemo(
    () => stringifyVariables(params.variables),
    [params.variables],
  );
  const enabledDatasets = useMemo(
    () => params.datasets.filter((dataset) => dataset.enabled),
    [params.datasets, datasetsSignature],
  );

  function clearRuntimeState(): void {
    setValues({});
    setConflicts([]);
    setLastError(null);
  }

  function stopConnector(): void {
    connectorRef.current?.stop();
    connectorRef.current = null;
    setRunning(false);
    clearRuntimeState();
  }

  function stop(): void {
    stopConnector();
  }

  useEffect(() => {
    stopConnector();

    if (!params.enabled || enabledDatasets.length === 0) return;

    const fetcher = params.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetcher) {
      const error: RuntimeHttpDatasetConnectorError = {
        kind: "network",
        datasetId: "",
        datasetName: "",
        message: "Fetch API is unavailable",
      };
      setLastError(error);
      onErrorRef.current?.(error);
      return;
    }

    const connector = createRuntimeHttpDatasetConnector({
      datasets: params.datasets,
      keys: params.requiredKeys,
      variables: params.variables,
      minFlushIntervalMs: params.minFlushIntervalMs,
      fetch: fetcher,
      onUpdate: (nextValues) => {
        setValues(nextValues);
      },
      onConflict: (nextConflicts) => {
        setConflicts(nextConflicts);
        onConflictRef.current?.(nextConflicts);
      },
      onError: (error) => {
        setLastError(error);
        onErrorRef.current?.(error);
      },
    });

    connectorRef.current = connector;
    connector.start();
    setRunning(true);

    return () => {
      connector.stop();
      if (connectorRef.current === connector) connectorRef.current = null;
      setRunning(false);
      clearRuntimeState();
    };
  }, [
    params.enabled,
    datasetsSignature,
    requiredKeysSignature,
    variablesSignature,
    params.fetch,
    params.minFlushIntervalMs,
  ]);

  return {
    values,
    conflicts,
    lastError,
    running,
    stop,
  };
}
