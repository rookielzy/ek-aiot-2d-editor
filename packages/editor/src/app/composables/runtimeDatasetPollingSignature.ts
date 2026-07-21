import {
  extractRuntimeDatasetPlaceholders,
  type DeepReadonly,
  type RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor-core";

import type { RuntimeHttpDataset } from "../../types/schema";

type ReadonlyRuntimeHttpDataset = DeepReadonly<RuntimeHttpDataset>;

function requestVariableNames(datasets: readonly ReadonlyRuntimeHttpDataset[]): string[] {
  const names = new Set<string>();
  const collect = (value: string): void => {
    for (const name of extractRuntimeDatasetPlaceholders(value)) names.add(name);
  };
  for (const dataset of datasets) {
    collect(dataset.request.url);
    for (const entry of dataset.request.query) {
      if (entry.enabled) collect(entry.value);
    }
    for (const entry of dataset.request.headers) {
      if (entry.enabled) collect(entry.value);
    }
    if (dataset.request.method !== "GET" && typeof dataset.request.bodyJson === "string") {
      collect(dataset.request.bodyJson);
    }
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

function orderedRequestVariables(
  variables: RuntimeDatasetVariableValues,
  names: readonly string[],
): RuntimeDatasetVariableValues {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = variables[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
}

/**
 * Captures only values that alter a live connector request. UI selection, test output, and drafts
 * intentionally stay out of this value so they cannot restart polling.
 */
export function createRuntimeDatasetPollingSignature(params: {
  readonly enabled: boolean;
  readonly datasets: readonly ReadonlyRuntimeHttpDataset[];
  readonly requiredKeys: readonly string[];
  readonly variables: RuntimeDatasetVariableValues;
}): string {
  const datasets = params.datasets.filter((dataset) => dataset.enabled);
  return JSON.stringify({
    enabled: params.enabled,
    datasets: datasets.map((dataset) => ({
      id: dataset.id,
      name: dataset.name,
      request: {
        method: dataset.request.method,
        url: dataset.request.url,
        query: dataset.request.query.map((entry) => ({
          id: entry.id,
          key: entry.key,
          value: entry.value,
          enabled: entry.enabled,
        })),
        headers: dataset.request.headers.map((entry) => ({
          id: entry.id,
          key: entry.key,
          value: entry.value,
          enabled: entry.enabled,
        })),
        bodyJson: dataset.request.bodyJson,
        includeRequiredKeys: dataset.request.includeRequiredKeys,
        requiredKeysParamName: dataset.request.requiredKeysParamName,
        intervalMs: dataset.request.intervalMs,
        timeoutMs: dataset.request.timeoutMs,
      },
      mapping: dataset.mapping,
    })),
    requiredKeys: [...new Set(params.requiredKeys)].sort((left, right) =>
      left.localeCompare(right),
    ),
    variables: orderedRequestVariables(params.variables, requestVariableNames(datasets)),
  });
}
