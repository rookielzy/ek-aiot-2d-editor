import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import type { NodeInstance, TopologicalConnection } from "../types/schema";

import {
  areHeadlessSessionValuesEqual,
  cloneAndFreezeHeadlessSessionValue,
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./sessionInternals";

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

export interface ClipboardSubgraph {
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly topologicalConnections: readonly DeepReadonly<TopologicalConnection>[];
}

export function selectClipboardSubgraph(
  document: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
  selectedNodeIds: readonly string[],
): ClipboardSubgraph {
  const selectedIds = new Set(selectedNodeIds);
  const topologicalConnections = document.topologicalConnections.filter(
    (connection) =>
      selectedIds.has(connection.source.nodeId) && selectedIds.has(connection.target.nodeId),
  );
  const includedNodeIds = new Set(
    document.nodes
      .filter((node) => selectedIds.has(node.id) && node.type !== "connection_route")
      .map((node) => node.id),
  );
  for (const connection of topologicalConnections) includedNodeIds.add(connection.routeNodeId);

  const nodes = document.nodes
    .map((node, index) => ({ node, index }))
    .filter((item) => includedNodeIds.has(item.node.id))
    .sort((left, right) => {
      const zDiff =
        resolveZIndex(left.node.visual.zIndex) - resolveZIndex(right.node.visual.zIndex);
      if (zDiff !== 0) return zDiff;
      return left.index - right.index;
    })
    .map((item) => item.node);

  return { nodes, topologicalConnections };
}

export function copySelectedNodes(
  state: HeadlessSessionMutableState,
  document: Pick<ReadonlyEditorDocument, "nodes" | "topologicalConnections">,
): CopySelectedNodesResult {
  if (state.selectedNodeIds.length === 0) return COPY_NO_OP_RESULT;

  const subgraph = selectClipboardSubgraph(document, state.selectedNodeIds);
  if (subgraph.nodes.length === 0) return COPY_NO_OP_RESULT;

  const nodes = cloneAndFreezeHeadlessSessionValue(subgraph.nodes);
  const topologicalConnections = cloneAndFreezeHeadlessSessionValue(
    subgraph.topologicalConnections,
  );
  if (
    state.clipboard.pasteCount === 0 &&
    areHeadlessSessionValuesEqual(state.clipboard.nodes, nodes) &&
    areHeadlessSessionValuesEqual(state.clipboard.topologicalConnections, topologicalConnections)
  ) {
    return copyCompleted(false);
  }

  state.clipboard = Object.freeze({ nodes, topologicalConnections, pasteCount: 0 });
  invalidateHeadlessSessionSnapshot(state);
  return copyCompleted(true);
}

export function incrementClipboardPasteCount(state: HeadlessSessionMutableState): boolean {
  if (state.clipboard.nodes.length === 0 || state.clipboard.pasteCount >= Number.MAX_SAFE_INTEGER) {
    return false;
  }
  state.clipboard = Object.freeze({
    nodes: state.clipboard.nodes,
    topologicalConnections: state.clipboard.topologicalConnections,
    pasteCount: state.clipboard.pasteCount + 1,
  });
  invalidateHeadlessSessionSnapshot(state);
  return true;
}
