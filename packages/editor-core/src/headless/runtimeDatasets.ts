import { RuntimeHttpDatasetMethod, type RuntimeHttpDataset } from "../types/schema";

import { cloneRuntimeHttpDataset, normalizeRuntimeHttpDataset } from "./document";
import { areRuntimeHttpDatasetsEqual } from "./equality";
import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function createDefaultRuntimeHttpDataset(
  params: { name?: string; fallbackName?: string } = {},
): RuntimeHttpDataset {
  const name =
    typeof params.name === "string" && params.name.trim().length > 0
      ? params.name.trim()
      : typeof params.fallbackName === "string" && params.fallbackName.trim().length > 0
        ? params.fallbackName.trim()
        : "HTTP Dataset";

  return {
    id: crypto.randomUUID(),
    name,
    enabled: true,
    request: {
      method: RuntimeHttpDatasetMethod.POST,
      url: "",
      query: [],
      headers: [],
      bodyJson: "{}",
      includeRequiredKeys: true,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

export function addRuntimeHttpDataset(
  state: HeadlessState,
  params: { name?: string; fallbackName?: string } = {},
): string {
  const dataset = createDefaultRuntimeHttpDataset(params);
  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets.push(dataset);
  return dataset.id;
}

export function patchRuntimeHttpDataset(
  state: HeadlessState,
  params: { dataset: RuntimeHttpDataset },
): void {
  const index = state.runtimeDatasets.findIndex((dataset) => dataset.id === params.dataset.id);
  if (index < 0) return;

  const previous = state.runtimeDatasets[index];
  if (!previous) return;

  const next = normalizeRuntimeHttpDataset(params.dataset);
  if (areRuntimeHttpDatasetsEqual(previous, next)) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets.splice(index, 1, next);
}

export function duplicateRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string; nameSuffix?: string } = { datasetId: "" },
): string | null {
  const dataset = state.runtimeDatasets.find((item) => item.id === params.datasetId);
  if (!dataset) return null;

  const copy = cloneRuntimeHttpDataset(dataset);
  copy.id = crypto.randomUUID();
  copy.name = `${copy.name}${params.nameSuffix ?? " Copy"}`;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const index = state.runtimeDatasets.findIndex((item) => item.id === params.datasetId);
  state.runtimeDatasets.splice(index + 1, 0, copy);
  return copy.id;
}

export function removeRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string },
): void {
  const next = state.runtimeDatasets.filter((dataset) => dataset.id !== params.datasetId);
  if (next.length === state.runtimeDatasets.length) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}

export function setRuntimeHttpDatasetEnabled(
  state: HeadlessState,
  params: { datasetId: string; enabled: boolean },
): void {
  const index = state.runtimeDatasets.findIndex((dataset) => dataset.id === params.datasetId);
  if (index < 0) return;
  const dataset = state.runtimeDatasets[index];
  if (!dataset || dataset.enabled === params.enabled) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets.splice(index, 1, { ...dataset, enabled: params.enabled });
}

export function reorderRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string; toIndex: number },
): void {
  const fromIndex = state.runtimeDatasets.findIndex((dataset) => dataset.id === params.datasetId);
  if (fromIndex < 0) return;
  const toIndex = Math.max(
    0,
    Math.min(Math.trunc(params.toIndex), state.runtimeDatasets.length - 1),
  );
  if (fromIndex === toIndex) return;

  const dataset = state.runtimeDatasets[fromIndex];
  if (!dataset) return;

  const next = [...state.runtimeDatasets];
  next.splice(fromIndex, 1);
  next.splice(toIndex, 0, dataset);

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}
