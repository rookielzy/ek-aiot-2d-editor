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

function canonicalRequiredKeys(keys: readonly string[]): string[] {
  return [...new Set(keys)].sort((a, b) => a.localeCompare(b));
}

function canonicalVariables(variables: RuntimeDatasetVariableValues): RuntimeDatasetVariableValues {
  return Object.fromEntries(
    Object.keys(variables)
      .sort((a, b) => a.localeCompare(b))
      .map((key) => [key, variables[key] ?? ""]),
  );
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

  const generationRef = useRef(0);
  const connectorRef = useRef<RuntimeHttpDatasetConnector | null>(null);
  const onErrorRef = useRef(params.onError);
  const onConflictRef = useRef(params.onConflict);
  onErrorRef.current = params.onError;
  onConflictRef.current = params.onConflict;

  const enabledDatasets = useMemo(
    () => params.datasets.filter((dataset) => dataset.enabled),
    [params.datasets],
  );
  const datasetsSignature = useMemo(() => JSON.stringify(enabledDatasets), [enabledDatasets]);
  const requiredKeys = useMemo(
    () => canonicalRequiredKeys(params.requiredKeys),
    [params.requiredKeys],
  );
  const requiredKeysSignature = useMemo(() => JSON.stringify(requiredKeys), [requiredKeys]);
  const variables = useMemo(() => canonicalVariables(params.variables), [params.variables]);
  const variablesSignature = useMemo(() => JSON.stringify(variables), [variables]);

  function clearRuntimeState(): void {
    setValues({});
    setConflicts([]);
    setLastError(null);
  }

  function stopConnector(): void {
    generationRef.current += 1;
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

    const generation = generationRef.current;
    const connector = createRuntimeHttpDatasetConnector({
      datasets: enabledDatasets,
      keys: requiredKeys,
      variables,
      minFlushIntervalMs: params.minFlushIntervalMs,
      fetch: fetcher,
      onUpdate: (nextValues) => {
        if (generationRef.current !== generation) return;
        setValues(nextValues);
      },
      onConflict: (nextConflicts) => {
        if (generationRef.current !== generation) return;
        setConflicts(nextConflicts);
        onConflictRef.current?.(nextConflicts);
      },
      onError: (error) => {
        if (generationRef.current !== generation) return;
        setLastError(error);
        onErrorRef.current?.(error);
      },
    });

    connectorRef.current = connector;
    connector.start();
    setRunning(true);

    return () => {
      generationRef.current += 1;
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
