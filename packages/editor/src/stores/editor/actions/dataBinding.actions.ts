import type { DataBindingItem } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { areDataBindingItemsEqual } from "../equality";
import { createDefaultDataBindingItem } from "../factories";
import { normalizeDataBindingItem } from "../normalize";

export function addNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; propertyName?: string },
): string | null {
  const index = this.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return null;

  const node = this.nodes[index];
  if (!node) return null;

  const nextBinding = createDefaultDataBindingItem({
    propertyName: params.propertyName,
  });
  const nextBindings = [...node.businessData.dataBindings, nextBinding];

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  this.nodes.splice(index, 1, nextNode);
  return nextBinding.id;
}

export function patchNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; binding: DataBindingItem },
): void {
  const nodeIndex = this.nodes.findIndex((node) => node.id === params.nodeId);
  if (nodeIndex < 0) return;

  const node = this.nodes[nodeIndex];
  if (!node) return;

  const bindingId = params.binding.id;
  const bindingIndex = node.businessData.dataBindings.findIndex((binding) => binding.id === bindingId);
  if (bindingIndex < 0) return;

  const prevBinding = node.businessData.dataBindings[bindingIndex];
  if (!prevBinding) return;

  const nextBinding = normalizeDataBindingItem(params.binding);
  if (areDataBindingItemsEqual(prevBinding, nextBinding)) return;

  const nextBindings = [...node.businessData.dataBindings];
  nextBindings.splice(bindingIndex, 1, nextBinding);

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  this.nodes.splice(nodeIndex, 1, nextNode);
}

export function removeNodeDataBinding(
  this: EditorStore,
  params: { nodeId: string; bindingId: string },
): void {
  const index = this.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node) return;

  const nextBindings = node.businessData.dataBindings.filter((binding) => binding.id !== params.bindingId);
  if (nextBindings.length === node.businessData.dataBindings.length) return;

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  this.nodes.splice(index, 1, nextNode);
}
