import {
  projectLegacyLayerPatches,
  resolveNodesWithLayerPatches,
  resolveNodesWithLayerReorder,
  resolveNodesWithLayerStepMove,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
} from "../commands/layerCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export type { LayerPatch, LayerReorderKind, LayerStepMoveKind } from "../commands/layerCommands";

function applyLayerResult(
  state: HeadlessState,
  nextNodes: HeadlessState["nodes"] | undefined,
): void {
  if (!nextNodes) return;
  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}

export function applyLayerPatches(state: HeadlessState, patches: LayerPatch[]): void {
  applyLayerResult(
    state,
    resolveNodesWithLayerPatches(state.nodes, projectLegacyLayerPatches(patches)),
  );
}

export function applyLayerReorder(state: HeadlessState, kind: LayerReorderKind): void {
  applyLayerResult(state, resolveNodesWithLayerReorder(state.nodes, state.selectedNodeIds, kind));
}

export function applyLayerStepMove(state: HeadlessState, kind: LayerStepMoveKind): void {
  applyLayerResult(state, resolveNodesWithLayerStepMove(state.nodes, state.selectedNodeIds, kind));
}

export function bringSelectedToFront(state: HeadlessState): void {
  applyLayerReorder(state, "front");
}

export function sendSelectedToBack(state: HeadlessState): void {
  applyLayerReorder(state, "back");
}

export function bringSelectedForward(state: HeadlessState): void {
  applyLayerStepMove(state, "forward");
}

export function sendSelectedBackward(state: HeadlessState): void {
  applyLayerStepMove(state, "backward");
}
