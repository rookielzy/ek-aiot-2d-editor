import type { ReadonlyEditorDocument } from "../commands/types";

import {
  areHeadlessSessionValuesEqual,
  cloneAndFreezeHeadlessSessionValue,
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./state";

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

export function copySelectedNodes(
  state: HeadlessSessionMutableState,
  document: Pick<ReadonlyEditorDocument, "nodes">,
): CopySelectedNodesResult {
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
    .map((item) => item.node);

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
