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
    ...canonical.defaultVisual,
    width: Number.isFinite(canonical.defaultVisual.width)
      ? canonical.defaultVisual.width
      : MIN_MATERIAL_DIMENSION,
    height: Number.isFinite(canonical.defaultVisual.height)
      ? canonical.defaultVisual.height
      : MIN_MATERIAL_DIMENSION,
  };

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

export function areMaterialsEqual(
  left: readonly DeepReadonly<MaterialItem>[],
  right: readonly DeepReadonly<MaterialItem>[],
) {
  return areHeadlessSessionValuesEqual(left, right);
}

export function setMaterials(
  state: HeadlessSessionMutableState,
  nextMaterials: readonly DeepReadonly<MaterialItem>[],
): boolean {
  const isolatedMaterials = createReadonlyMaterials(nextMaterials);
  if (areMaterialsEqual(state.materials, isolatedMaterials)) return false;

  state.materials = isolatedMaterials;
  invalidateHeadlessSessionSnapshot(state);
  return true;
}
