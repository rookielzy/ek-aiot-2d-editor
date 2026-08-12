import type { DeepReadonly } from "../commands/types";
import type { MaterialItem } from "../types/schema";
import { cloneMaterialItem as cloneCanonicalMaterialItem } from "../materials/materialContract";

import {
  areHeadlessSessionValuesEqual,
  cloneAndFreezeHeadlessSessionValue,
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./sessionInternals";

const MIN_MATERIAL_DIMENSION = 8;

function cloneHeadlessMaterialItem(
  material: DeepReadonly<MaterialItem>,
  path: string,
): MaterialItem {
  const canonical = cloneCanonicalMaterialItem(material, path);
  const defaultVisual: MaterialItem["defaultVisual"] = {
    width: Number.isFinite(canonical.defaultVisual.width)
      ? canonical.defaultVisual.width
      : MIN_MATERIAL_DIMENSION,
    height: Number.isFinite(canonical.defaultVisual.height)
      ? canonical.defaultVisual.height
      : MIN_MATERIAL_DIMENSION,
    renderType: canonical.defaultVisual.renderType,
  };
  if (typeof canonical.defaultVisual.src === "string") {
    defaultVisual.src = canonical.defaultVisual.src;
  }

  return {
    ...canonical,
    defaultVisual,
  };
}

function createReadonlyMaterials(
  materials: readonly DeepReadonly<MaterialItem>[],
): readonly DeepReadonly<MaterialItem>[] {
  return cloneAndFreezeHeadlessSessionValue(
    materials.map((material, index) => cloneHeadlessMaterialItem(material, `materials[${index}]`)),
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
