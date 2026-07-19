import {
  PASTE_OFFSET_STEP,
  projectPasteNodesIntent,
  resolveNodesWithDeletedTargets,
  resolveNodesWithPastedNodes,
} from "../commands/clipboardCommands";
import type { ReadonlyEditorDocument } from "../commands/types";

import { cloneNodeInstance } from "./document";
import { checkpointHistory } from "./history";
import { clearSelection, setSelectedNodeIds } from "./selection";
import {
  areHeadlessSessionValuesEqual,
  cloneAndFreezeHeadlessSessionValue,
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
  type HeadlessState,
} from "./state";

export { PASTE_OFFSET_STEP };

export type CopySelectedNodesResult =
  | { readonly status: "copied"; readonly changed: boolean }
  | { readonly status: "no-op"; readonly changed: false };

const COPY_NO_OP_RESULT: CopySelectedNodesResult = Object.freeze({
  status: "no-op",
  changed: false,
});

function copyCompleted(changed: boolean): CopySelectedNodesResult {
  return Object.freeze({ status: "copied", changed });
}

function resolveZIndex(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function copySelectedNodesLegacy(state: HeadlessState): void {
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

export function copySelectedNodes(
  state: HeadlessSessionMutableState,
  document: Pick<ReadonlyEditorDocument, "nodes">,
): CopySelectedNodesResult;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function copySelectedNodes(state: HeadlessState): void;
export function copySelectedNodes(
  state: HeadlessSessionMutableState | HeadlessState,
  document?: Pick<ReadonlyEditorDocument, "nodes">,
): CopySelectedNodesResult | void {
  if (!document) {
    copySelectedNodesLegacy(state as HeadlessState);
    return;
  }

  if (state.selectedNodeIds.length === 0) return COPY_NO_OP_RESULT;

  const selectedIds = new Set(state.selectedNodeIds);
  const picked = document.nodes
    .map((node, index) => ({ node, index }))
    .filter((item) => selectedIds.has(item.node.id))
    .sort((left, right) => {
      const zDiff =
        resolveZIndex(left.node.visual.zIndex) - resolveZIndex(right.node.visual.zIndex);
      if (zDiff !== 0) return zDiff;
      return left.index - right.index;
    })
    .map((item) => cloneNodeInstance(item.node));

  if (picked.length === 0) return COPY_NO_OP_RESULT;

  const nodes = cloneAndFreezeHeadlessSessionValue(picked);
  if (
    state.clipboard.pasteCount === 0 &&
    areHeadlessSessionValuesEqual(state.clipboard.nodes, nodes)
  ) {
    return copyCompleted(false);
  }

  state.clipboard = Object.freeze({ nodes, pasteCount: 0 });
  invalidateHeadlessSessionSnapshot(state as HeadlessSessionMutableState);
  return copyCompleted(true);
}

export function incrementClipboardPasteCount(state: HeadlessSessionMutableState): boolean {
  if (state.clipboard.nodes.length === 0 || state.clipboard.pasteCount >= Number.MAX_SAFE_INTEGER) {
    return false;
  }
  state.clipboard = Object.freeze({
    nodes: state.clipboard.nodes,
    pasteCount: state.clipboard.pasteCount + 1,
  });
  invalidateHeadlessSessionSnapshot(state);
  return true;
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
