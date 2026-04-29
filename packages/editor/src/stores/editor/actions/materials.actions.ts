import type { MaterialItem } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { setMaterials as setCoreMaterials } from "@ek-aiot/2d-editor-core";

export function setMaterials(this: EditorStore, nextMaterials: MaterialItem[]): void {
  setCoreMaterials(this, nextMaterials);
}
