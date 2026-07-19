import {
  PASTE_OFFSET_STEP,
  projectPasteNodesIntent,
  resolveNodesWithDeletedTargets,
  resolveNodesWithPastedNodes,
} from "../commands/clipboardCommands";

import { cloneNodeInstance } from "./document";
import { checkpointHistory } from "./history";
import { clearSelection, setSelectedNodeIds } from "./selection";
import type { HeadlessState } from "./state";

export { PASTE_OFFSET_STEP };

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

  const intent = projectPasteNodesIntent({
    nodes: state.clipboard.nodes,
    pasteCount: state.clipboard.pasteCount,
  });
  const nextNodes = resolveNodesWithPastedNodes(state.nodes, intent);
  if (!nextNodes) return [];
  const nextIds = intent.nodes.map((node) => node.id);

  checkpointHistory(state);
  state.nodes = nextNodes;
  setSelectedNodeIds(state, nextIds);
  state.clipboard.pasteCount += 1;
  return nextIds;
}

export function deleteSelectedNodes(state: HeadlessState): void {
  if (state.selectedNodeIds.length === 0) return;

  const intent = { targetIds: [...new Set(state.selectedNodeIds)] };
  const nextNodes = resolveNodesWithDeletedTargets(state.nodes, intent);
  if (!nextNodes) return;

  checkpointHistory(state);
  state.nodes = nextNodes;
  clearSelection(state);
}
