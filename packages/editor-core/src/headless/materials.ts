import type { MaterialItem } from "../types/schema";

export interface HeadlessMaterialsState {
  materials: MaterialItem[];
}

function cloneMaterialItem(material: MaterialItem): MaterialItem {
  return {
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
      renderType: material.defaultVisual.renderType,
      src: material.defaultVisual.src,
    },
  };
}

function cloneMaterials(materials: readonly MaterialItem[]): MaterialItem[] {
  return materials.map((material) => cloneMaterialItem(material));
}

export function setMaterials(state: HeadlessMaterialsState, nextMaterials: MaterialItem[]): void {
  state.materials = cloneMaterials(nextMaterials);
}
