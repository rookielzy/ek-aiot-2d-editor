import type { MaterialItem } from "../types/schema";
import {
  MaterialMergeStrategy,
  type MaterialMergeStrategy as MaterialMergeStrategyValue,
} from "../types/ui";

export function cloneMaterialItem(material: MaterialItem): MaterialItem {
  return {
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    ...(material.ports
      ? { ports: material.ports.map((port) => ({ ...port, anchor: { ...port.anchor } })) }
      : {}),
    defaultVisual: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
      renderType: material.defaultVisual.renderType,
      src: material.defaultVisual.src,
    },
  };
}

export function cloneMaterials(materials: readonly MaterialItem[]): MaterialItem[] {
  return materials.map((material) => cloneMaterialItem(material));
}

export function resolveEditorMaterials(params: {
  builtinMaterials: readonly MaterialItem[];
  runtimeMaterials: readonly MaterialItem[];
  strategy: MaterialMergeStrategyValue;
}): MaterialItem[] {
  if (params.strategy === MaterialMergeStrategy.REPLACE) {
    return cloneMaterials(params.runtimeMaterials);
  }

  const merged = cloneMaterials(params.builtinMaterials);
  const indexByType = new Map<string, number>();

  merged.forEach((material, index) => {
    indexByType.set(material.type, index);
  });

  for (const material of params.runtimeMaterials) {
    const nextMaterial = cloneMaterialItem(material);
    const existingIndex = indexByType.get(nextMaterial.type);

    if (existingIndex === undefined) {
      indexByType.set(nextMaterial.type, merged.length);
      merged.push(nextMaterial);
      continue;
    }

    merged[existingIndex] = nextMaterial;
  }

  return merged;
}
