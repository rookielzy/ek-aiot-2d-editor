import type { RuntimeVisualRule } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import {
  addNodeVisualRule as addNodeVisualRuleCore,
  patchNodeVisualRule as patchNodeVisualRuleCore,
  removeNodeVisualRule as removeNodeVisualRuleCore,
} from "@ek-aiot/2d-editor-core";

export function addNodeVisualRule(
  this: EditorStore,
  params: { nodeId: string; target: RuntimeVisualRule["target"] },
): string | null {
  return addNodeVisualRuleCore(this, params);
}

export function patchNodeVisualRule(
  this: EditorStore,
  params: { nodeId: string; rule: RuntimeVisualRule },
): void {
  patchNodeVisualRuleCore(this, params);
}

export function removeNodeVisualRule(
  this: EditorStore,
  params: { nodeId: string; ruleId: string },
): void {
  removeNodeVisualRuleCore(this, params);
}
