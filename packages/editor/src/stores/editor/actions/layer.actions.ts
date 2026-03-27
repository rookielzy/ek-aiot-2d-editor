import type { EditorStore } from "../../editor.store";

import {
  buildLayerReorderPatches,
  buildLayerStepMovePatches,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
} from "../layerOps";

export function applyLayerPatches(this: EditorStore, patches: LayerPatch[]): void {
  if (patches.length === 0) return;

  const nextZIndexById = new Map<string, number>();
  for (const patch of patches) nextZIndexById.set(patch.id, patch.zIndex);

  let changed = false;
  const nextNodes = this.nodes.map((node) => {
    const nextZIndex = nextZIndexById.get(node.id);
    if (nextZIndex === undefined || node.visual.zIndex === nextZIndex) return node;
    changed = true;
    return {
      ...node,
      visual: {
        ...node.visual,
        zIndex: nextZIndex,
      },
    };
  });

  if (!changed) return;
  this.captureHistoryCheckpoint({ mergeKey: null });
  this.nodes = nextNodes;
}

export function applyLayerReorder(this: EditorStore, kind: LayerReorderKind): void {
  if (this.selectedNodeIds.length === 0) return;

  const patches = buildLayerReorderPatches({
    nodes: this.nodes,
    selectedNodeIds: this.selectedNodeIds,
    kind,
  });
  this.applyLayerPatches(patches);
}

export function applyLayerStepMove(this: EditorStore, kind: LayerStepMoveKind): void {
  if (this.selectedNodeIds.length === 0) return;

  const patches = buildLayerStepMovePatches({
    nodes: this.nodes,
    selectedNodeIds: this.selectedNodeIds,
    kind,
  });
  this.applyLayerPatches(patches);
}

export function bringSelectedToFront(this: EditorStore): void {
  this.applyLayerReorder("front");
}

export function sendSelectedToBack(this: EditorStore): void {
  this.applyLayerReorder("back");
}

export function bringSelectedForward(this: EditorStore): void {
  this.applyLayerStepMove("forward");
}

export function sendSelectedBackward(this: EditorStore): void {
  this.applyLayerStepMove("backward");
}
