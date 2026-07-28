import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";
import {
  layoutLayeredGrid,
  type LayoutDirection,
  type LayoutRegion,
  type LayoutSpacingPreset,
} from "../geometry/layout";
import { fallbackRenderTypeForNodeType, shouldKeepRatioForRenderType } from "../utils/render";
import { issueDocumentCommand } from "./commandIssuer";
import {
  canonicalizeCommandTargetIds,
  encodeCanonicalTargetKey,
  projectVisualPatches,
  resolveNodesWithVisualPatches,
  type ProjectedVisualNodePatch,
  type RawVisualNodePatch,
} from "./spatialCommandSupport";
import type { DeepReadonly, DocumentCommand } from "./types";
import { rerouteSemanticPipes } from "./semanticPipeSupport";

export type AlignKind = "left" | "right" | "top" | "bottom" | "hcenter" | "vcenter";
export type DistributeKind = "hspace" | "vspace";
export type MatchSizeKind = "width" | "height" | "both";

export type LayoutNodesCommandInput = {
  readonly targetIds: readonly string[];
  readonly direction: LayoutDirection;
  readonly spacing: LayoutSpacingPreset;
  readonly region: LayoutRegion;
};

export type AlignNodesCommandInput = {
  readonly targetIds: readonly string[];
  readonly kind: AlignKind;
};

export type DistributeNodesCommandInput = {
  readonly targetIds: readonly string[];
  readonly kind: DistributeKind;
};

export type MatchNodeSizesCommandInput = {
  readonly targetIds: readonly string[];
  readonly kind: MatchSizeKind;
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly materials: readonly DeepReadonly<MaterialItem>[];
};

export type MoveNodesCommandPatch = {
  readonly id: string;
  readonly patch: { readonly x?: number; readonly y?: number };
};

export type TransformNodesCommandPatch = {
  readonly id: string;
  readonly patch: {
    readonly x?: number;
    readonly y?: number;
    readonly width?: number;
    readonly height?: number;
    readonly rotation?: number;
    readonly scaleX?: number;
    readonly scaleY?: number;
  };
};

export type PatchNodesAppearanceCommandPatch = {
  readonly id: string;
  readonly patch: {
    readonly opacity?: number;
    readonly fill?: string;
    readonly stroke?: string;
    readonly strokeWidth?: number;
  };
};

export type MoveNodesCommandInput = readonly MoveNodesCommandPatch[];
export type TransformNodesCommandInput = readonly TransformNodesCommandPatch[];
export type PatchNodesAppearanceCommandInput = readonly PatchNodesAppearanceCommandPatch[];

type FinalVisualCommandIntent = { readonly patches: ProjectedVisualNodePatch[] };

type SetNodesVisibleCommandIntent = {
  readonly targetIds: string[];
  readonly visible: boolean | null;
};

type NudgeNodesCommandIntent = {
  readonly targetIds: string[];
  readonly dx: number | null;
  readonly dy: number | null;
};

type AlignNodesCommandIntent = {
  readonly targetIds: string[];
  readonly kind: AlignKind;
};

type DistributeNodesCommandIntent = {
  readonly targetIds: string[];
  readonly kind: DistributeKind;
};

type KeepRatioDecision = { readonly id: string; readonly keepRatio: boolean };

type MatchNodeSizesCommandIntent = {
  readonly targetIds: string[];
  readonly kind: MatchSizeKind;
  readonly keepRatioDecisions: KeepRatioDecision[];
};

type LayoutNodesCommandIntent = {
  readonly targetIds: string[];
  readonly direction: LayoutDirection;
  readonly spacing: LayoutSpacingPreset;
  readonly region: LayoutRegion;
};

type GeometryPatch = { readonly id: string; readonly patch: Partial<NodeInstance["visual"]> };
type IndexedNode = { readonly node: NodeInstance; readonly sortIndex: number };
type MatchSizeItem = { readonly node: NodeInstance; readonly keepRatio: boolean };

const MOVE_FIELDS = ["x", "y"] as const;
const TRANSFORM_FIELDS = ["x", "y", "width", "height", "rotation", "scaleX", "scaleY"] as const;
const APPEARANCE_FIELDS = ["opacity", "fill", "stroke", "strokeWidth"] as const;

function createFinalVisualCommand(
  type:
    | "node.visual.move"
    | "node.visual.transform"
    | "node.visual.appearance"
    | "node.visual.set-visible",
  patches: readonly RawVisualNodePatch[],
  fields: Parameters<typeof projectVisualPatches>[1],
): DocumentCommand {
  const intent: FinalVisualCommandIntent = { patches: projectVisualPatches(patches, fields) };
  return issueDocumentCommand({ type }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithVisualPatches(draft.nodes, frozenIntent.patches);
    if (type === "node.visual.move" || type === "node.visual.transform") {
      applySpatialNodesWithReroute(draft, nextNodes, "normal");
    } else if (nextNodes) {
      draft.nodes = nextNodes;
    }
    return {};
  });
}

function applySpatialNodesWithReroute(
  draft: EditorDocument,
  nextNodes: NodeInstance[] | undefined,
  spacing: LayoutSpacingPreset,
): void {
  if (!nextNodes) return;
  const rerouted = rerouteSemanticPipes({
    nodes: nextNodes,
    canvas: draft.canvas.fixedSize,
    spacing,
  });
  if (rerouted.status === "failed") throw new Error(rerouted.code);
  draft.nodes = [...rerouted.nodes];
}

export function resolveNodesWithVisibility(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  visible: boolean | null,
): NodeInstance[] | undefined {
  if (visible === null) return undefined;
  const targetSet = new Set(targetIds);
  const targetNodes = nodes.filter((node) => targetSet.has(node.id));
  if (targetNodes.length < 2) return undefined;
  const patches: ProjectedVisualNodePatch[] = targetNodes
    .filter((node) => node.visual.visible !== visible)
    .map((node) => ({ id: node.id, operations: [{ field: "visible", value: visible }] }));
  return resolveNodesWithVisualPatches(nodes, patches);
}

export function resolveNodesWithNudge(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  delta: { readonly dx: number | null; readonly dy: number | null },
): NodeInstance[] | undefined {
  const { dx, dy } = delta;
  if (dx === null || dy === null || (dx === 0 && dy === 0)) {
    return undefined;
  }
  const targetSet = new Set(targetIds);
  const patches: ProjectedVisualNodePatch[] = nodes
    .filter((node) => targetSet.has(node.id))
    .map((node) => ({
      id: node.id,
      operations: [
        { field: "x", value: node.visual.x + dx },
        { field: "y", value: node.visual.y + dy },
      ],
    }));
  return resolveNodesWithVisualPatches(nodes, patches);
}

export function createMoveNodesCommand(input: MoveNodesCommandInput): DocumentCommand {
  return createFinalVisualCommand("node.visual.move", input, MOVE_FIELDS);
}

export function createTransformNodesCommand(input: TransformNodesCommandInput): DocumentCommand {
  return createFinalVisualCommand("node.visual.transform", input, TRANSFORM_FIELDS);
}

export function createPatchNodesAppearanceCommand(
  input: PatchNodesAppearanceCommandInput,
): DocumentCommand {
  return createFinalVisualCommand("node.visual.appearance", input, APPEARANCE_FIELDS);
}

export function createSetNodeVisibleCommand(nodeId: string, visible: boolean): DocumentCommand {
  return createFinalVisualCommand(
    "node.visual.set-visible",
    [{ id: nodeId, patch: { visible } }],
    ["visible"],
  );
}

export function createSetNodesVisibleCommand(
  targetIds: readonly string[],
  visible: boolean,
): DocumentCommand {
  const intent: SetNodesVisibleCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(targetIds),
    visible: typeof visible === "boolean" ? visible : null,
  };
  return issueDocumentCommand(
    { type: "node.visual.set-visible" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithVisibility(
        draft.nodes,
        frozenIntent.targetIds,
        frozenIntent.visible,
      );
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}

export function createNudgeNodesCommand(
  targetIds: readonly string[],
  delta: { readonly dx: number; readonly dy: number },
): DocumentCommand {
  const canonicalTargetIds = canonicalizeCommandTargetIds(targetIds);
  const intent: NudgeNodesCommandIntent = {
    targetIds: canonicalTargetIds,
    dx: Number.isFinite(delta.dx) ? delta.dx : null,
    dy: Number.isFinite(delta.dy) ? delta.dy : null,
  };
  return issueDocumentCommand(
    {
      type: "node.visual.nudge",
      merge: {
        group: "keyboard-nudge",
        targetKey: encodeCanonicalTargetKey(canonicalTargetIds),
      },
    },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithNudge(draft.nodes, frozenIntent.targetIds, frozenIntent);
      applySpatialNodesWithReroute(draft, nextNodes, "normal");
      return {};
    },
  );
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isGeometryNodeValid(node: NodeInstance): boolean {
  const visual = node.visual;
  return (
    typeof node.id === "string" &&
    node.id.length > 0 &&
    Number.isFinite(visual.x) &&
    Number.isFinite(visual.y) &&
    isFinitePositive(visual.width) &&
    isFinitePositive(visual.height)
  );
}

function bboxOf(nodes: readonly NodeInstance[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
} {
  const first = nodes[0];
  if (!first) throw new Error("bboxOf requires at least 1 node");

  let minX = first.visual.x;
  let minY = first.visual.y;
  let maxX = first.visual.x + first.visual.width;
  let maxY = first.visual.y + first.visual.height;

  for (const node of nodes.slice(1)) {
    minX = Math.min(minX, node.visual.x);
    minY = Math.min(minY, node.visual.y);
    maxX = Math.max(maxX, node.visual.x + node.visual.width);
    maxY = Math.max(maxY, node.visual.y + node.visual.height);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function applyGeometryPatches(
  nodes: readonly NodeInstance[],
  patches: readonly GeometryPatch[],
): NodeInstance[] | undefined {
  return resolveNodesWithVisualPatches(
    nodes,
    projectVisualPatches(patches, ["x", "y", "width", "height"]),
  );
}

function buildAlignPatches(nodes: readonly NodeInstance[], kind: AlignKind): GeometryPatch[] {
  if (nodes.length < 2) return [];
  const box = bboxOf(nodes);
  const patches: GeometryPatch[] = [];

  for (const node of nodes) {
    const visual = node.visual;
    if (kind === "left") {
      if (visual.x !== box.minX) patches.push({ id: node.id, patch: { x: box.minX } });
    } else if (kind === "right") {
      const x = box.maxX - visual.width;
      if (visual.x !== x) patches.push({ id: node.id, patch: { x } });
    } else if (kind === "top") {
      if (visual.y !== box.minY) patches.push({ id: node.id, patch: { y: box.minY } });
    } else if (kind === "bottom") {
      const y = box.maxY - visual.height;
      if (visual.y !== y) patches.push({ id: node.id, patch: { y } });
    } else if (kind === "hcenter") {
      const x = box.centerX - visual.width / 2;
      if (visual.x !== x) patches.push({ id: node.id, patch: { x } });
    } else {
      const y = box.centerY - visual.height / 2;
      if (visual.y !== y) patches.push({ id: node.id, patch: { y } });
    }
  }

  return patches;
}

function compareHorizontal(left: IndexedNode, right: IndexedNode): number {
  return (
    left.node.visual.x - right.node.visual.x ||
    left.node.visual.y - right.node.visual.y ||
    left.sortIndex - right.sortIndex
  );
}

function compareVertical(left: IndexedNode, right: IndexedNode): number {
  return (
    left.node.visual.y - right.node.visual.y ||
    left.node.visual.x - right.node.visual.x ||
    left.sortIndex - right.sortIndex
  );
}

function buildHorizontalDistributePatches(items: readonly IndexedNode[]): GeometryPatch[] {
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return [];
  const span = last.node.visual.x + last.node.visual.width - first.node.visual.x;
  const occupied = items.reduce((sum, item) => sum + item.node.visual.width, 0);
  const gap = (span - occupied) / (items.length - 1);
  const patches: GeometryPatch[] = [];
  let cursor = first.node.visual.x + first.node.visual.width + gap;

  for (const item of items.slice(1)) {
    const x = cursor;
    if (item.node.visual.x !== x) patches.push({ id: item.node.id, patch: { x } });
    cursor = x + item.node.visual.width + gap;
  }
  return patches;
}

function buildVerticalDistributePatches(items: readonly IndexedNode[]): GeometryPatch[] {
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) return [];
  const span = last.node.visual.y + last.node.visual.height - first.node.visual.y;
  const occupied = items.reduce((sum, item) => sum + item.node.visual.height, 0);
  const gap = (span - occupied) / (items.length - 1);
  const patches: GeometryPatch[] = [];
  let cursor = first.node.visual.y + first.node.visual.height + gap;

  for (const item of items.slice(1)) {
    const y = cursor;
    if (item.node.visual.y !== y) patches.push({ id: item.node.id, patch: { y } });
    cursor = y + item.node.visual.height + gap;
  }
  return patches;
}

function resolveAspectRatio(node: NodeInstance): number {
  const ratio = node.visual.height / node.visual.width;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

function buildMatchSizePatches(
  items: readonly MatchSizeItem[],
  kind: MatchSizeKind,
): GeometryPatch[] {
  if (items.length < 2) return [];
  const targetWidth = Math.max(...items.map((item) => item.node.visual.width));
  const targetHeight = Math.max(...items.map((item) => item.node.visual.height));
  const patches: GeometryPatch[] = [];

  for (const item of items) {
    const patch: Partial<NodeInstance["visual"]> = {};
    if (kind === "width" || kind === "both") {
      if (item.node.visual.width !== targetWidth) patch.width = targetWidth;
    }
    if (kind === "height" || kind === "both") {
      if (item.node.visual.height !== targetHeight) patch.height = targetHeight;
    }
    if (kind === "width" && item.keepRatio) {
      const height = targetWidth * resolveAspectRatio(item.node);
      if (item.node.visual.height !== height) patch.height = height;
    }
    if (kind === "height" && item.keepRatio) {
      const width = targetHeight / resolveAspectRatio(item.node);
      if (item.node.visual.width !== width) patch.width = width;
    }
    if (Object.keys(patch).length > 0) patches.push({ id: item.node.id, patch });
  }
  return patches;
}

export function projectKeepRatioDecisions(
  nodes: readonly DeepReadonly<NodeInstance>[],
  materials: readonly DeepReadonly<MaterialItem>[],
  targetIds: readonly string[],
): KeepRatioDecision[] {
  const targetSet = new Set(targetIds);
  const materialByType = new Map<string, DeepReadonly<MaterialItem>>();
  for (const material of materials) {
    if (!materialByType.has(material.type)) materialByType.set(material.type, material);
  }
  return nodes
    .filter((node) => targetSet.has(node.id))
    .map((node) => {
      const material = materialByType.get(node.type);
      const renderType =
        material?.defaultVisual.renderType ?? fallbackRenderTypeForNodeType(node.type);
      return { id: node.id, keepRatio: shouldKeepRatioForRenderType(renderType) };
    });
}

export function resolveNodesWithAlignment(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  kind: AlignKind,
): NodeInstance[] | undefined {
  const targetSet = new Set(targetIds);
  const targets = nodes.filter((node) => targetSet.has(node.id) && isGeometryNodeValid(node));
  return applyGeometryPatches(nodes, buildAlignPatches(targets, kind));
}

export function resolveNodesWithDistribution(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  kind: DistributeKind,
): NodeInstance[] | undefined {
  const targetSet = new Set(targetIds);
  const items = nodes
    .map((node, sortIndex) => ({ node, sortIndex }))
    .filter((item) => targetSet.has(item.node.id) && isGeometryNodeValid(item.node));
  if (items.length < 3) return undefined;
  const ordered = [...items].sort(kind === "hspace" ? compareHorizontal : compareVertical);
  const patches =
    kind === "hspace"
      ? buildHorizontalDistributePatches(ordered)
      : buildVerticalDistributePatches(ordered);
  return applyGeometryPatches(nodes, patches);
}

export function resolveNodesWithMatchedSizes(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  keepRatioDecisions: readonly KeepRatioDecision[],
  kind: MatchSizeKind,
): NodeInstance[] | undefined {
  const targetSet = new Set(targetIds);
  const keepRatioById = new Map(keepRatioDecisions.map((item) => [item.id, item.keepRatio]));
  const items = nodes
    .filter((node) => targetSet.has(node.id) && isGeometryNodeValid(node))
    .map((node) => ({ node, keepRatio: keepRatioById.get(node.id) ?? false }));
  return applyGeometryPatches(nodes, buildMatchSizePatches(items, kind));
}

export function createAlignNodesCommand(input: AlignNodesCommandInput): DocumentCommand {
  const intent: AlignNodesCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(input.targetIds),
    kind: input.kind,
  };
  return issueDocumentCommand({ type: "node.geometry.align" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithAlignment(
      draft.nodes,
      frozenIntent.targetIds,
      frozenIntent.kind,
    );
    applySpatialNodesWithReroute(draft, nextNodes, "normal");
    return {};
  });
}

export function createDistributeNodesCommand(input: DistributeNodesCommandInput): DocumentCommand {
  const intent: DistributeNodesCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(input.targetIds),
    kind: input.kind,
  };
  return issueDocumentCommand(
    { type: "node.geometry.distribute" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithDistribution(
        draft.nodes,
        frozenIntent.targetIds,
        frozenIntent.kind,
      );
      applySpatialNodesWithReroute(draft, nextNodes, "normal");
      return {};
    },
  );
}

export function createMatchNodeSizesCommand(input: MatchNodeSizesCommandInput): DocumentCommand {
  const targetIds = canonicalizeCommandTargetIds(input.targetIds);
  const intent: MatchNodeSizesCommandIntent = {
    targetIds,
    kind: input.kind,
    keepRatioDecisions: projectKeepRatioDecisions(input.nodes, input.materials, targetIds),
  };
  return issueDocumentCommand(
    { type: "node.geometry.match-size" },
    intent,
    (draft, frozenIntent) => {
      const nextNodes = resolveNodesWithMatchedSizes(
        draft.nodes,
        frozenIntent.targetIds,
        frozenIntent.keepRatioDecisions,
        frozenIntent.kind,
      );
      applySpatialNodesWithReroute(draft, nextNodes, "normal");
      return {};
    },
  );
}

export function createLayoutNodesCommand(input: LayoutNodesCommandInput): DocumentCommand {
  const intent: LayoutNodesCommandIntent = {
    targetIds: canonicalizeCommandTargetIds(input.targetIds),
    direction: input.direction,
    spacing: input.spacing,
    region: input.region,
  };
  return issueDocumentCommand({ type: "node.geometry.layout" }, intent, (draft, frozenIntent) => {
    if (frozenIntent.targetIds.length === 0) return {};
    const targetSet = new Set(frozenIntent.targetIds);
    const targets = draft.nodes.filter(
      (node) => targetSet.has(node.id) && node.type !== "pipe_path",
    );
    if (targets.length !== frozenIntent.targetIds.length) throw new Error("LAYOUT_NOT_FOUND");
    const layout = layoutLayeredGrid({
      nodes: targets,
      obstacles: draft.nodes.filter((node) => !targetSet.has(node.id) && node.type !== "pipe_path"),
      canvas: draft.canvas.fixedSize,
      direction: frozenIntent.direction,
      spacing: frozenIntent.spacing,
      region: frozenIntent.region,
    });
    if (layout.status === "failed") throw new Error(layout.code);
    const nextNodes = resolveNodesWithVisualPatches(
      draft.nodes,
      projectVisualPatches(
        layout.positions.map((position) => ({
          id: position.id,
          patch: { x: position.x, y: position.y },
        })),
        ["x", "y"],
      ),
    );
    applySpatialNodesWithReroute(draft, nextNodes, frozenIntent.spacing);
    return {};
  });
}
