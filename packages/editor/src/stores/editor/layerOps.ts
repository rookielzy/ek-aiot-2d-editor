import type { NodeInstance } from "../../types/schema";

export type LayerReorderKind = "front" | "back";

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

export function getLayerOrderedItems(nodes: NodeInstance[]): LayerOrderedItem[] {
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

export function buildLayerReorderPatches(params: {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  kind: LayerReorderKind;
}): LayerPatch[] {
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
