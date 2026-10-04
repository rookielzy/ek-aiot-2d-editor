import type { NodeInstance } from "../types/schema";
import { commandInputTypeError, requireNonBlankIdentity } from "./contentCommandSupport";
import { issueDocumentCommand } from "./commandIssuer";
import { canonicalizeCommandTargetIds } from "./spatialCommandSupport";
import type { DeepReadonly, DocumentCommand } from "./types";

export type LayerReorderKind = "front" | "back";
export type LayerStepMoveKind = "forward" | "backward";

export interface LayerPatch {
  id: string;
  zIndex: number;
}

export type PatchNodeLayersCommandInput = readonly LayerPatch[];

export type ReorderNodeLayersCommandInput = {
  readonly targetIds: readonly string[];
  readonly kind: LayerReorderKind;
};

export type StepNodeLayersCommandInput = {
  readonly targetIds: readonly string[];
  readonly kind: LayerStepMoveKind;
};

type LayerPatchIntentItem = { readonly id: string; readonly zIndex: number };
type LayerPatchCommandIntent = { readonly patches: LayerPatchIntentItem[] };

type LayerReorderCommandIntent = {
  readonly targetIds: string[];
  readonly kind: LayerReorderKind;
};

type LayerStepMoveCommandIntent = {
  readonly targetIds: string[];
  readonly kind: LayerStepMoveKind;
};

type LayerOrderedItem = {
  readonly id: string;
  readonly zIndex: number;
  readonly storeIndex: number;
};

function projectLayerPatchesInternal(
  patches: readonly LayerPatch[],
  validateIdentities: boolean,
): LayerPatch[] {
  if (!Array.isArray(patches)) {
    throw commandInputTypeError("layer patches", "expected an array");
  }

  const lastZIndexById = new Map<string, number>();
  for (const patch of patches) {
    if (typeof patch !== "object" || patch === null) {
      throw commandInputTypeError("layer patch", "expected an object");
    }
    const id = validateIdentities ? requireNonBlankIdentity(patch.id, "Target ID") : patch.id;
    lastZIndexById.set(id, patch.zIndex);
  }

  const ids = validateIdentities
    ? canonicalizeCommandTargetIds([...lastZIndexById.keys()])
    : [...lastZIndexById.keys()];
  return ids.flatMap((id) => {
    const zIndex = lastZIndexById.get(id);
    return typeof zIndex === "number" && Number.isFinite(zIndex) ? [{ id, zIndex }] : [];
  });
}

function projectLayerPatches(patches: readonly LayerPatch[]): LayerPatch[] {
  return projectLayerPatchesInternal(patches, true);
}

export function projectLegacyLayerPatches(patches: readonly LayerPatch[]): LayerPatch[] {
  return projectLayerPatchesInternal(patches, false);
}

function comparableZIndex(node: DeepReadonly<NodeInstance>): number {
  return Number.isFinite(node.visual.zIndex) ? node.visual.zIndex : 0;
}

function getLayerOrderedItems(nodes: readonly DeepReadonly<NodeInstance>[]): LayerOrderedItem[] {
  return nodes
    .map((node, storeIndex) => ({ id: node.id, zIndex: comparableZIndex(node), storeIndex }))
    .sort((left, right) => left.zIndex - right.zIndex || left.storeIndex - right.storeIndex);
}

/** Whether the existing layer commands can change the selected render order. */
export function getLayerMoveAvailability(
  nodes: readonly DeepReadonly<NodeInstance>[],
  targetIds: readonly string[],
): { forward: boolean; backward: boolean } {
  const selected = new Set(targetIds);
  const ordered = getLayerOrderedItems(nodes);
  if (!ordered.some((item) => selected.has(item.id))) return { forward: false, backward: false };
  // Layer commands also normalize zIndex, even when render order stays the same.
  const needsNormalization = ordered.some((item, index) => item.zIndex !== index);
  let seenSelected = false;
  let seenUnselected = false;
  let forward = needsNormalization;
  let backward = needsNormalization;
  for (const item of ordered) {
    if (selected.has(item.id)) {
      backward ||= seenUnselected;
      seenSelected = true;
    } else {
      forward ||= seenSelected;
      seenUnselected = true;
    }
  }
  return { forward, backward };
}

function effectiveTargetSet(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
): Set<string> {
  const existingIds = new Set(nodes.map((node) => node.id));
  return new Set(targetIds.filter((id) => existingIds.has(id)));
}

function buildBoundaryOrderedIds(
  orderedItems: readonly LayerOrderedItem[],
  selectedIds: ReadonlySet<string>,
  kind: LayerReorderKind,
): string[] {
  const selected: string[] = [];
  const unselected: string[] = [];
  for (const item of orderedItems) {
    (selectedIds.has(item.id) ? selected : unselected).push(item.id);
  }
  return kind === "front" ? [...unselected, ...selected] : [...selected, ...unselected];
}

function buildStepOrderedIds(
  orderedItems: readonly LayerOrderedItem[],
  selectedIds: ReadonlySet<string>,
  kind: LayerStepMoveKind,
): string[] {
  const orderedIds = orderedItems.map((item) => item.id);
  if (kind === "forward") {
    for (let index = orderedIds.length - 2; index >= 0; index -= 1) {
      const currentId = orderedIds[index];
      const nextId = orderedIds[index + 1];
      if (
        currentId === undefined ||
        nextId === undefined ||
        !selectedIds.has(currentId) ||
        selectedIds.has(nextId)
      ) {
        continue;
      }
      orderedIds[index] = nextId;
      orderedIds[index + 1] = currentId;
    }
    return orderedIds;
  }

  for (let index = 1; index < orderedIds.length; index += 1) {
    const previousId = orderedIds[index - 1];
    const currentId = orderedIds[index];
    if (
      previousId === undefined ||
      currentId === undefined ||
      !selectedIds.has(currentId) ||
      selectedIds.has(previousId)
    ) {
      continue;
    }
    orderedIds[index - 1] = currentId;
    orderedIds[index] = previousId;
  }
  return orderedIds;
}

function buildNormalizedLayerPatches(
  nodes: readonly NodeInstance[],
  orderedIds: readonly string[],
): LayerPatch[] {
  const currentZIndexById = new Map(nodes.map((node) => [node.id, node.visual.zIndex]));
  const patches: LayerPatch[] = [];
  for (let index = 0; index < orderedIds.length; index += 1) {
    const id = orderedIds[index];
    if (id !== undefined && currentZIndexById.get(id) !== index) {
      patches.push({ id, zIndex: index });
    }
  }
  return patches;
}

export function resolveNodesWithLayerPatches(
  nodes: readonly NodeInstance[],
  patches: readonly LayerPatch[],
): NodeInstance[] | undefined {
  const zIndexById = new Map(patches.map((patch) => [patch.id, patch.zIndex]));
  let changed = false;
  const nextNodes = nodes.map((node) => {
    const zIndex = zIndexById.get(node.id);
    if (zIndex === undefined || !Number.isFinite(zIndex) || node.visual.zIndex === zIndex) {
      return node;
    }
    changed = true;
    return { ...node, visual: { ...node.visual, zIndex } };
  });
  return changed ? nextNodes : undefined;
}

export function resolveNodesWithLayerReorder(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  kind: LayerReorderKind,
): NodeInstance[] | undefined {
  const selectedIds = effectiveTargetSet(nodes, targetIds);
  if (selectedIds.size === 0) return undefined;
  const orderedIds = buildBoundaryOrderedIds(getLayerOrderedItems(nodes), selectedIds, kind);
  return resolveNodesWithLayerPatches(nodes, buildNormalizedLayerPatches(nodes, orderedIds));
}

export function resolveNodesWithLayerStepMove(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  kind: LayerStepMoveKind,
): NodeInstance[] | undefined {
  if (nodes.length < 2) return undefined;
  const selectedIds = effectiveTargetSet(nodes, targetIds);
  if (selectedIds.size === 0) return undefined;
  const orderedIds = buildStepOrderedIds(getLayerOrderedItems(nodes), selectedIds, kind);
  return resolveNodesWithLayerPatches(nodes, buildNormalizedLayerPatches(nodes, orderedIds));
}

export function createPatchNodeLayersCommand(input: PatchNodeLayersCommandInput): DocumentCommand {
  const intent: LayerPatchCommandIntent = { patches: projectLayerPatches(input) };
  return issueDocumentCommand({ type: "node.layer.patch" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithLayerPatches(draft.nodes, frozenIntent.patches);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function createReorderNodeLayersCommand(
  input: ReorderNodeLayersCommandInput,
): DocumentCommand {
  const intent: LayerReorderCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(input.targetIds),
    kind: input.kind,
  };
  return issueDocumentCommand(
    { type: `node.layer.${input.kind}` },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithLayerReorder(
        draft.nodes,
        frozenIntent.targetIds,
        frozenIntent.kind,
      );
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}

export function createStepNodeLayersCommand(input: StepNodeLayersCommandInput): DocumentCommand {
  const intent: LayerStepMoveCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(input.targetIds),
    kind: input.kind,
  };
  return issueDocumentCommand(
    { type: `node.layer.${input.kind}` },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithLayerStepMove(
        draft.nodes,
        frozenIntent.targetIds,
        frozenIntent.kind,
      );
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}
