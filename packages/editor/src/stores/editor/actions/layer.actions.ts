import type { EditorStore } from "../../editor.store";

import {
  applyLayerPatches as applyLayerPatchesCore,
  applyLayerReorder as applyLayerReorderCore,
  applyLayerStepMove as applyLayerStepMoveCore,
  bringSelectedForward as bringSelectedForwardCore,
  bringSelectedToFront as bringSelectedToFrontCore,
  sendSelectedBackward as sendSelectedBackwardCore,
  sendSelectedToBack as sendSelectedToBackCore,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
} from "@ek-aiot/2d-editor-core";

export function applyLayerPatches(this: EditorStore, patches: LayerPatch[]): void {
  applyLayerPatchesCore(this, patches);
}

export function applyLayerReorder(this: EditorStore, kind: LayerReorderKind): void {
  applyLayerReorderCore(this, kind);
}

export function applyLayerStepMove(this: EditorStore, kind: LayerStepMoveKind): void {
  applyLayerStepMoveCore(this, kind);
}

export function bringSelectedToFront(this: EditorStore): void {
  bringSelectedToFrontCore(this);
}

export function sendSelectedToBack(this: EditorStore): void {
  sendSelectedToBackCore(this);
}

export function bringSelectedForward(this: EditorStore): void {
  bringSelectedForwardCore(this);
}

export function sendSelectedBackward(this: EditorStore): void {
  sendSelectedBackwardCore(this);
}
