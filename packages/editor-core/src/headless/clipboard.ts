import type { DataBindingItem, NodeInstance } from "../types/schema";

import { cloneNodeInstance } from "./document";
import { checkpointHistory } from "./history";
import { clearSelection, setSelectedNodeIds } from "./selection";
import type { HeadlessState } from "./state";

export const PASTE_OFFSET_STEP = 24;

function resolveZIndex(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function copySelectedNodes(state: HeadlessState): void {
  if (state.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(state.selectedNodeIds);
  const picked = state.nodes
    .map((node, index) => ({ node, index }))
    .filter((item) => selectedIds.has(item.node.id))
    .sort((a, b) => {
      const zDiff = resolveZIndex(a.node.visual.zIndex) - resolveZIndex(b.node.visual.zIndex);
      if (zDiff !== 0) return zDiff;
      return a.index - b.index;
    })
    .map((item) => cloneNodeInstance(item.node));

  if (picked.length === 0) return;

  state.clipboard.nodes = picked;
  state.clipboard.pasteCount = 0;
}

export function pasteClipboard(state: HeadlessState): string[] {
  if (state.clipboard.nodes.length === 0) return [];

  const delta = PASTE_OFFSET_STEP * (state.clipboard.pasteCount + 1);
  const maxZIndex = state.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, resolveZIndex(node.visual.zIndex)),
    -1,
  );

  const nextNodes: NodeInstance[] = [];
  const nextIds: string[] = [];

  for (const sourceNode of state.clipboard.nodes) {
    const cloned = cloneNodeInstance(sourceNode);
    const id = crypto.randomUUID();
    nextIds.push(id);

    const nextBindings: DataBindingItem[] = cloned.businessData.dataBindings.map((binding) => ({
      ...binding,
      id: crypto.randomUUID(),
    }));

    nextNodes.push({
      ...cloned,
      id,
      visual: {
        ...cloned.visual,
        x: cloned.visual.x + delta,
        y: cloned.visual.y + delta,
        zIndex: maxZIndex + nextNodes.length + 1,
      },
      businessData: {
        ...cloned.businessData,
        dataBindings: nextBindings,
      },
    });
  }

  if (nextNodes.length === 0) return [];

  checkpointHistory(state);
  state.nodes.push(...nextNodes);
  setSelectedNodeIds(state, nextIds);
  state.clipboard.pasteCount += 1;
  return nextIds;
}

export function deleteSelectedNodes(state: HeadlessState): void {
  if (state.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(state.selectedNodeIds);
  const nextNodes = state.nodes.filter((node) => !selectedIds.has(node.id));
  if (nextNodes.length === state.nodes.length) return;

  checkpointHistory(state);
  state.nodes = nextNodes;
  clearSelection(state);
}
