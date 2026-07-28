import type { DeepReadonly } from "../commands/types";
import type { MaterialItem } from "../types/schema";
import { cloneMaterialPortDefinitions } from "../commands/documentOperations";

import {
  areHeadlessSessionValuesEqual,
  cloneAndFreezeHeadlessSessionValue,
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./sessionInternals";

const MIN_MATERIAL_DIMENSION = 8;

function cloneMaterialItem(material: DeepReadonly<MaterialItem>): MaterialItem {
  const defaultVisual: MaterialItem["defaultVisual"] = {
    width: Number.isFinite(material.defaultVisual.width)
      ? material.defaultVisual.width
      : MIN_MATERIAL_DIMENSION,
    height: Number.isFinite(material.defaultVisual.height)
      ? material.defaultVisual.height
      : MIN_MATERIAL_DIMENSION,
    renderType: material.defaultVisual.renderType,
  };
  if (typeof material.defaultVisual.src === "string") {
    defaultVisual.src = material.defaultVisual.src;
  }

  const next: MaterialItem = {
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual,
  };
  const ports = cloneMaterialPortDefinitions(material.ports);
  if (ports.length > 0) next.ports = ports;
  return next;
}

function createReadonlyMaterials(
  materials: readonly DeepReadonly<MaterialItem>[],
): readonly DeepReadonly<MaterialItem>[] {
  return cloneAndFreezeHeadlessSessionValue(
    materials.map((material) => cloneMaterialItem(material)),
  );
}

export function setMaterials(
  state: HeadlessSessionMutableState,
  nextMaterials: readonly DeepReadonly<MaterialItem>[],
): boolean {
  const isolatedMaterials = createReadonlyMaterials(nextMaterials);
  if (areHeadlessSessionValuesEqual(state.materials, isolatedMaterials)) return false;

  state.materials = isolatedMaterials;
  invalidateHeadlessSessionSnapshot(state);
  return true;
}
