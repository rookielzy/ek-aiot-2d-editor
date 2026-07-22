import {
  createBuiltinMaterials as createCoreBuiltinMaterials,
  type BuiltinMaterialLabels,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";

import { ZH_CN_MESSAGES } from "../i18n/messages";
import type { EditorMessages } from "../types/ui";

const DEFAULT_MATERIAL_LABELS: BuiltinMaterialLabels = ZH_CN_MESSAGES.materials;

export function createBuiltinMaterials(
  materialMessages: Partial<EditorMessages["materials"]> = DEFAULT_MATERIAL_LABELS,
): MaterialItem[] {
  return createCoreBuiltinMaterials({ ...DEFAULT_MATERIAL_LABELS, ...materialMessages });
}

export const materials: MaterialItem[] = createBuiltinMaterials();
