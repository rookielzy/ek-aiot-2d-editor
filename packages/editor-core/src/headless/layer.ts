import type { NodeInstance } from "../types/schema";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export type LayerReorderKind = "front" | "back";
export type LayerStepMoveKind = "forward" | "backward";

export interface LayerOrderedItem {
  id: string;
  zIndex: number;
  storeIndex: number;
}

export interface LayerPatch {
  id: string;
  zIndex: number;
}

function resolveComparableZIndex(node: NodeInstance): number {
  const zIndex = node.visual.zIndex;
  return Number.isFinite(zIndex) ? zIndex : 0;
}

function buildNextOrderedIds(params: {
  orderedItems: LayerOrderedItem[];
  selectedIdSet: Set<string>;
  kind: LayerReorderKind;
}): string[] {
  const selected: string[] = [];
  const unselected: string[] = [];

  for (const item of params.orderedItems) {
    if (params.selectedIdSet.has(item.id)) selected.push(item.id);
    else unselected.push(item.id);
  }

  if (params.kind === "front") return [...unselected, ...selected];
  return [...selected, ...unselected];
}

function buildStepMovedOrderedIds(params: {
  orderedItems: LayerOrderedItem[];
  selectedIdSet: Set<string>;
  kind: LayerStepMoveKind;
}): string[] {
  const orderedIds = params.orderedItems.map((item) => item.id);
  if (orderedIds.length < 2) return orderedIds;

  if (params.kind === "forward") {
    for (let index = orderedIds.length - 2; index >= 0; index -= 1) {
      const currentId = orderedIds[index];
      const nextId = orderedIds[index + 1];
      if (!currentId || !nextId) continue;
      if (!params.selectedIdSet.has(currentId)) continue;
      if (params.selectedIdSet.has(nextId)) continue;
      orderedIds[index] = nextId;
      orderedIds[index + 1] = currentId;
    }

    return orderedIds;
  }

  for (let index = 1; index < orderedIds.length; index += 1) {
    const previousId = orderedIds[index - 1];
    const currentId = orderedIds[index];
    if (!previousId || !currentId) continue;
    if (!params.selectedIdSet.has(currentId)) continue;
    if (params.selectedIdSet.has(previousId)) continue;
    orderedIds[index - 1] = currentId;
    orderedIds[index] = previousId;
  }

  return orderedIds;
}

function buildNormalizedLayerPatches(params: {
  nodes: NodeInstance[];
  orderedIds: string[];
}): LayerPatch[] {
  const currentZIndexById = new Map<string, number>();
  for (const node of params.nodes) {
    currentZIndexById.set(node.id, node.visual.zIndex);
  }

  const patches: LayerPatch[] = [];
  for (let index = 0; index < params.orderedIds.length; index += 1) {
    const id = params.orderedIds[index];
    if (!id) continue;

    const nextZIndex = index;
    const currentZIndex = currentZIndexById.get(id);
    if (currentZIndex === nextZIndex) continue;
    patches.push({ id, zIndex: nextZIndex });
  }

  return patches;
}

function resolveEffectiveSelectedIds(params: {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
}): string[] {
  if (params.nodes.length === 0) return [];
  if (params.selectedNodeIds.length === 0) return [];

  const existingIds = new Set<string>();
  for (const node of params.nodes) existingIds.add(node.id);

  const selectedIds: string[] = [];
  const seen = new Set<string>();
  for (const id of params.selectedNodeIds) {
    if (seen.has(id)) continue;
    if (!existingIds.has(id)) continue;
    seen.add(id);
    selectedIds.push(id);
  }

  return selectedIds;
}

function getLayerOrderedItems(nodes: NodeInstance[]): LayerOrderedItem[] {
  return nodes
    .map((node, storeIndex) => ({
      id: node.id,
      zIndex: resolveComparableZIndex(node),
      storeIndex,
    }))
    .sort((a, b) => {
      const zDiff = a.zIndex - b.zIndex;
      if (zDiff !== 0) return zDiff;
      return a.storeIndex - b.storeIndex;
    });
}

function buildLayerReorderPatches(params: {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  kind: LayerReorderKind;
}): LayerPatch[] {
  if (params.nodes.length === 0) return [];
  if (params.selectedNodeIds.length === 0) return [];

  const selectedIds = resolveEffectiveSelectedIds(params);
  if (selectedIds.length === 0) return [];

  const orderedItems = getLayerOrderedItems(params.nodes);
  const orderedIds = buildNextOrderedIds({
    orderedItems,
    selectedIdSet: new Set(selectedIds),
    kind: params.kind,
  });

  return buildNormalizedLayerPatches({
    nodes: params.nodes,
    orderedIds,
  });
}

function buildLayerStepMovePatches(params: {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  kind: LayerStepMoveKind;
}): LayerPatch[] {
  if (params.nodes.length === 0) return [];
  if (params.selectedNodeIds.length === 0) return [];

  const selectedIds = resolveEffectiveSelectedIds(params);
  if (selectedIds.length === 0) return [];

  const orderedItems = getLayerOrderedItems(params.nodes);
  const orderedIds = buildStepMovedOrderedIds({
    orderedItems,
    selectedIdSet: new Set(selectedIds),
    kind: params.kind,
  });

  return buildNormalizedLayerPatches({
    nodes: params.nodes,
    orderedIds,
  });
}

export function applyLayerPatches(state: HeadlessState, patches: LayerPatch[]): void {
  if (patches.length === 0) return;

  const nextZIndexById = new Map<string, number>();
  for (const patch of patches) nextZIndexById.set(patch.id, patch.zIndex);

  let changed = false;
  const nextNodes = state.nodes.map((node) => {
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
  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}

export function applyLayerReorder(state: HeadlessState, kind: LayerReorderKind): void {
  if (state.selectedNodeIds.length === 0) return;

  const patches = buildLayerReorderPatches({
    nodes: state.nodes,
    selectedNodeIds: state.selectedNodeIds,
    kind,
  });
  applyLayerPatches(state, patches);
}

export function applyLayerStepMove(state: HeadlessState, kind: LayerStepMoveKind): void {
  if (state.selectedNodeIds.length === 0) return;

  const patches = buildLayerStepMovePatches({
    nodes: state.nodes,
    selectedNodeIds: state.selectedNodeIds,
    kind,
  });
  applyLayerPatches(state, patches);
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
