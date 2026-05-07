import type { BindingValues } from "../../types/runtime";

export interface RuntimeDatasetMappedValues {
  datasetId: string;
  datasetName: string;
  values: BindingValues;
}

export interface RuntimeDatasetKeyConflict {
  key: string;
  datasetIds: string[];
  datasetNames: string[];
}

export function findRuntimeDatasetKeyConflicts(
  datasets: readonly RuntimeDatasetMappedValues[],
): RuntimeDatasetKeyConflict[] {
  const producers = new Map<string, Array<{ id: string; name: string }>>();

  for (const dataset of datasets) {
    for (const key of Object.keys(dataset.values)) {
      const list = producers.get(key) ?? [];
      list.push({ id: dataset.datasetId, name: dataset.datasetName });
      producers.set(key, list);
    }
  }

  const conflicts: RuntimeDatasetKeyConflict[] = [];
  for (const [key, list] of producers) {
    if (list.length <= 1) continue;
    conflicts.push({
      key,
      datasetIds: list.map((item) => item.id),
      datasetNames: list.map((item) => item.name),
    });
  }

  return conflicts;
}

export function mergeRuntimeDatasetBindingValues(
  datasets: readonly RuntimeDatasetMappedValues[],
): BindingValues {
  const merged: BindingValues = {};
  for (const dataset of datasets) Object.assign(merged, dataset.values);
  return merged;
}
