import type { NodeInstance } from "../types/schema";
import { resolveNodesWithNudge, resolveNodesWithVisibility } from "../commands/geometryCommands";
import { resolveNodesWithText } from "../commands/nodeCommands";
import {
  projectLegacyVisualPatches,
  resolveNodesWithVisualPatches,
} from "../commands/spatialCommandSupport";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function setSelectedNodesVisible(state: HeadlessState, visible: boolean): void {
  const nextNodes = resolveNodesWithVisibility(state.nodes, state.selectedNodeIds, visible);
  if (!nextNodes) return;
  captureHistoryCheckpoint(state, { mergeKey: "nodesVisual" });
  state.nodes = nextNodes;
}

export function nudgeSelectedNodes(state: HeadlessState, params: { dx: number; dy: number }): void {
  const delta = {
    dx: Number.isFinite(params.dx) ? params.dx : null,
    dy: Number.isFinite(params.dy) ? params.dy : null,
  };
  const nextNodes = resolveNodesWithNudge(state.nodes, state.selectedNodeIds, delta);
  if (!nextNodes) return;
  captureHistoryCheckpoint(state, { mergeKey: "nodesVisual" });
  state.nodes = nextNodes;
}

export function patchNodesVisual(
  state: HeadlessState,
  patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
): void {
  const projected = projectLegacyVisualPatches(patches);
  const nextNodes = resolveNodesWithVisualPatches(state.nodes, projected);
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: "nodesVisual" });
  state.nodes = nextNodes;
}

export function patchNodeText(state: HeadlessState, params: { id: string; text: string }): void {
  const nextNodes = resolveNodesWithText(state.nodes, {
    nodeId: params.id,
    text: params.text,
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}
