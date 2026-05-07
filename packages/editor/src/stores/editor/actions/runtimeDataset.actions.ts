import {
  addRuntimeHttpDataset as addRuntimeHttpDatasetCore,
  duplicateRuntimeHttpDataset as duplicateRuntimeHttpDatasetCore,
  patchRuntimeHttpDataset as patchRuntimeHttpDatasetCore,
  removeRuntimeHttpDataset as removeRuntimeHttpDatasetCore,
  reorderRuntimeHttpDataset as reorderRuntimeHttpDatasetCore,
  setRuntimeHttpDatasetEnabled as setRuntimeHttpDatasetEnabledCore,
} from "@ek-aiot/2d-editor-core";

import type { RuntimeHttpDataset } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

export function addRuntimeHttpDataset(
  this: EditorStore,
  params: { name?: string; fallbackName?: string } = {},
): string {
  return addRuntimeHttpDatasetCore(this, params);
}

export function patchRuntimeHttpDataset(
  this: EditorStore,
  params: { dataset: RuntimeHttpDataset },
): void {
  patchRuntimeHttpDatasetCore(this, params);
}

export function duplicateRuntimeHttpDataset(
  this: EditorStore,
  params: { datasetId: string; nameSuffix?: string },
): string | null {
  return duplicateRuntimeHttpDatasetCore(this, params);
}

export function removeRuntimeHttpDataset(this: EditorStore, params: { datasetId: string }): void {
  removeRuntimeHttpDatasetCore(this, params);
}

export function setRuntimeHttpDatasetEnabled(
  this: EditorStore,
  params: { datasetId: string; enabled: boolean },
): void {
  setRuntimeHttpDatasetEnabledCore(this, params);
}

export function reorderRuntimeHttpDataset(
  this: EditorStore,
  params: { datasetId: string; toIndex: number },
): void {
  reorderRuntimeHttpDatasetCore(this, params);
}
