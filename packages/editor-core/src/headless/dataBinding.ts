import type { DataBindingItem, NodeInstance } from "../types/schema";

import { normalizeDataBindingItem } from "./document";
import { areDataBindingItemsEqual } from "./equality";
import { captureHistoryCheckpoint } from "./history";
import { createDefaultDataBindingItem } from "./node";
import type { HeadlessState } from "./state";

export function addNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; propertyName?: string; fallbackPropertyName?: string },
): string | null {
  const index = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return null;

  const node = state.nodes[index];
  if (!node) return null;

  const nextBinding = createDefaultDataBindingItem({
    propertyName: params.propertyName,
    fallbackPropertyName: params.fallbackPropertyName,
  });
  const nextBindings = [...node.businessData.dataBindings, nextBinding];

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  state.nodes.splice(index, 1, nextNode);
  return nextBinding.id;
}

export function patchNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; binding: DataBindingItem },
): void {
  const nodeIndex = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (nodeIndex < 0) return;

  const node = state.nodes[nodeIndex];
  if (!node) return;

  const bindingId = params.binding.id;
  const bindingIndex = node.businessData.dataBindings.findIndex(
    (binding) => binding.id === bindingId,
  );
  if (bindingIndex < 0) return;

  const prevBinding = node.businessData.dataBindings[bindingIndex];
  if (!prevBinding) return;

  const nextBinding = normalizeDataBindingItem(params.binding);
  if (areDataBindingItemsEqual(prevBinding, nextBinding)) return;

  const nextBindings = [...node.businessData.dataBindings];
  nextBindings.splice(bindingIndex, 1, nextBinding);

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  state.nodes.splice(nodeIndex, 1, nextNode);
}

export function removeNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; bindingId: string },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.nodeId);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;

  const nextBindings = node.businessData.dataBindings.filter(
    (binding) => binding.id !== params.bindingId,
  );
  if (nextBindings.length === node.businessData.dataBindings.length) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, dataBindings: nextBindings },
  };
  state.nodes.splice(index, 1, nextNode);
}
