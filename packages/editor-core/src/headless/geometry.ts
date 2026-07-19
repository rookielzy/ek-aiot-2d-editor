import {
  projectKeepRatioDecisions,
  resolveNodesWithAlignment,
  resolveNodesWithDistribution,
  resolveNodesWithMatchedSizes,
  type AlignKind,
  type DistributeKind,
  type MatchSizeKind,
} from "../commands/geometryCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export type { AlignKind, DistributeKind, MatchSizeKind } from "../commands/geometryCommands";

function applyGeometryResult(
  state: HeadlessState,
  nextNodes: HeadlessState["nodes"] | undefined,
): void {
  if (!nextNodes) return;
  captureHistoryCheckpoint(state, { mergeKey: "nodesVisual" });
  state.nodes = nextNodes;
}

export function alignSelectedNodes(state: HeadlessState, params: { kind: AlignKind }): void {
  applyGeometryResult(
    state,
    resolveNodesWithAlignment(state.nodes, state.selectedNodeIds, params.kind),
  );
}

export function distributeSelectedNodes(
  state: HeadlessState,
  params: { kind: DistributeKind },
): void {
  applyGeometryResult(
    state,
    resolveNodesWithDistribution(state.nodes, state.selectedNodeIds, params.kind),
  );
}

export function matchSelectedSizes(state: HeadlessState, params: { kind: MatchSizeKind }): void {
  const keepRatioDecisions = projectKeepRatioDecisions(
    state.nodes,
    state.materials,
    state.selectedNodeIds,
  );
  applyGeometryResult(
    state,
    resolveNodesWithMatchedSizes(
      state.nodes,
      state.selectedNodeIds,
      keepRatioDecisions,
      params.kind,
    ),
  );
}
