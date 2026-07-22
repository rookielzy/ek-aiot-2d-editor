import {
  createBuiltinMaterials as createCoreBuiltinMaterials,
  type BuiltinMaterialLabels,
  type MaterialItem,
} from "@ek-aiot/2d-editor-core";

import { DEFAULT_REACT_EDITOR_MESSAGES, type ReactEditorMessages } from "../i18n/messages";

const DEFAULT_MATERIAL_LABELS: BuiltinMaterialLabels = DEFAULT_REACT_EDITOR_MESSAGES.materials;

export function createBuiltinMaterials(
  materialMessages: Partial<ReactEditorMessages["materials"]> = DEFAULT_MATERIAL_LABELS,
): MaterialItem[] {
  return createCoreBuiltinMaterials({ ...DEFAULT_MATERIAL_LABELS, ...materialMessages });
}

export const builtinMaterials: MaterialItem[] = createBuiltinMaterials();
