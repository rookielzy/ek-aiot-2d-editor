import { cloneMaterials } from "../../../materials/resolve";
import type { MaterialItem } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

export function setMaterials(this: EditorStore, nextMaterials: MaterialItem[]): void {
  this.materials = cloneMaterials(nextMaterials);
}
