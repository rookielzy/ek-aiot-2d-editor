import type { DataBindingItem } from "../types/schema";
import {
  createDefaultDataBindingWithIdentity,
  projectDataBindingReplacement,
  resolveNodesWithAddedDataBinding,
  resolveNodesWithRemovedDataBinding,
  resolveNodesWithUpdatedDataBinding,
} from "../commands/bindingCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function addNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; propertyName?: string; fallbackPropertyName?: string },
): string | null {
  if (!state.nodes.some((node) => node.id === params.nodeId)) return null;
  const bindingId = crypto.randomUUID();
  const nextBinding = createDefaultDataBindingWithIdentity(bindingId, params);
  const nextNodes = resolveNodesWithAddedDataBinding(state.nodes, {
    nodeId: params.nodeId,
    binding: nextBinding,
  });
  if (!nextNodes) return null;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
  return nextBinding.id;
}

export function patchNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; binding: DataBindingItem },
): void {
  const node = state.nodes.find((item) => item.id === params.nodeId);
  if (!node) return;
  if (!node.businessData.dataBindings.some((binding) => binding.id === params.binding.id)) return;

  const binding = projectDataBindingReplacement(params.binding);
  const nextNodes = resolveNodesWithUpdatedDataBinding(state.nodes, {
    nodeId: params.nodeId,
    binding,
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}

export function removeNodeDataBinding(
  state: HeadlessState,
  params: { nodeId: string; bindingId: string },
): void {
  const nextNodes = resolveNodesWithRemovedDataBinding(state.nodes, params);
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}
