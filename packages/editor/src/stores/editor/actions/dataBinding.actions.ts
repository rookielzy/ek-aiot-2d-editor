import type { DataBindingItem } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import {
  addNodeDataBinding as addNodeDataBindingCore,
  patchNodeDataBinding as patchNodeDataBindingCore,
  removeNodeDataBinding as removeNodeDataBindingCore,
} from "@ek-aiot/2d-editor-core";

import { ZH_CN_MESSAGES } from "../../../i18n/messages";

export function addNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; propertyName?: string },
): string | null {
  return addNodeDataBindingCore(this, {
    nodeId: params.nodeId,
    propertyName: params.propertyName,
    fallbackPropertyName: ZH_CN_MESSAGES.defaults.newBindingName,
  });
}

export function patchNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; binding: DataBindingItem },
): void {
  patchNodeDataBindingCore(this, params);
}

export function removeNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; bindingId: string },
): void {
  removeNodeDataBindingCore(this, params);
}
