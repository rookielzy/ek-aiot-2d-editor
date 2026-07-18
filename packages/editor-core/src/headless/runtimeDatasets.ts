import type { RuntimeHttpDataset } from "../types/schema";
import {
  createDefaultRuntimeHttpDatasetWithIdentity,
  projectRuntimeDatasetDuplicateIntent,
  projectRuntimeDatasetReplacement,
  resolveRuntimeDatasetsWithAddedDataset,
  resolveRuntimeDatasetsWithDuplicatedDataset,
  resolveRuntimeDatasetsWithEnabledDataset,
  resolveRuntimeDatasetsWithRemovedDataset,
  resolveRuntimeDatasetsWithReorderedDataset,
  resolveRuntimeDatasetsWithUpdatedDataset,
} from "../commands/runtimeDatasetCommands";
import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function createDefaultRuntimeHttpDataset(
  params: { name?: string; fallbackName?: string } = {},
): RuntimeHttpDataset {
  return createDefaultRuntimeHttpDatasetWithIdentity(crypto.randomUUID(), params);
}

export function addRuntimeHttpDataset(
  state: HeadlessState,
  params: { name?: string; fallbackName?: string } = {},
): string {
  const dataset = createDefaultRuntimeHttpDataset(params);
  const next = resolveRuntimeDatasetsWithAddedDataset(state.runtimeDatasets, { dataset });
  if (!next) return dataset.id;
  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
  return dataset.id;
}

export function patchRuntimeHttpDataset(
  state: HeadlessState,
  params: { dataset: RuntimeHttpDataset },
): void {
  if (!state.runtimeDatasets.some((dataset) => dataset.id === params.dataset.id)) return;
  const dataset = projectRuntimeDatasetReplacement(params.dataset);
  const next = resolveRuntimeDatasetsWithUpdatedDataset(state.runtimeDatasets, { dataset });
  if (!next) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}

export function duplicateRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string; nameSuffix?: string } = { datasetId: "" },
): string | null {
  const dataset = state.runtimeDatasets.find((item) => item.id === params.datasetId);
  if (!dataset) return null;

  const intent = projectRuntimeDatasetDuplicateIntent({
    sourceDataset: dataset,
    ...(params.nameSuffix === undefined ? {} : { nameSuffix: params.nameSuffix }),
  });
  const next = resolveRuntimeDatasetsWithDuplicatedDataset(state.runtimeDatasets, intent);
  if (!next) return null;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
  return intent.copy.id;
}

export function removeRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string },
): void {
  const next = resolveRuntimeDatasetsWithRemovedDataset(state.runtimeDatasets, params);
  if (!next) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}

export function setRuntimeHttpDatasetEnabled(
  state: HeadlessState,
  params: { datasetId: string; enabled: boolean },
): void {
  const next = resolveRuntimeDatasetsWithEnabledDataset(state.runtimeDatasets, params);
  if (!next) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}

export function reorderRuntimeHttpDataset(
  state: HeadlessState,
  params: { datasetId: string; toIndex: number },
): void {
  const next = resolveRuntimeDatasetsWithReorderedDataset(state.runtimeDatasets, {
    datasetId: params.datasetId,
    toIndex: Number.isFinite(params.toIndex) ? Math.trunc(params.toIndex) : null,
  });
  if (!next) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.runtimeDatasets = next;
}
