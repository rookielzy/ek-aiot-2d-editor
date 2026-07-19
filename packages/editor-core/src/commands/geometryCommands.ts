import type { NodeInstance } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  canonicalizeCommandTargetIds,
  encodeCanonicalTargetKey,
  projectVisualPatches,
  resolveNodesWithVisualPatches,
  type ProjectedVisualNodePatch,
  type RawVisualNodePatch,
} from "./spatialCommandSupport";
import type { DocumentCommand } from "./types";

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

const MOVE_FIELDS = ["x", "y"] as const;
const TRANSFORM_FIELDS = ["x", "y", "width", "height", "rotation", "scaleX", "scaleY"] as const;
const APPEARANCE_FIELDS = ["opacity", "fill", "stroke", "strokeWidth"] as const;

function createFinalVisualCommand(
  type: "node.visual.move" | "node.visual.transform" | "node.visual.appearance",
  patches: readonly RawVisualNodePatch[],
  fields: Parameters<typeof projectVisualPatches>[1],
): DocumentCommand {
  const intent: FinalVisualCommandIntent = { patches: projectVisualPatches(patches, fields) };
  return issueDocumentCommand({ type }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithVisualPatches(draft.nodes, frozenIntent.patches);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function resolveNodesWithVisibility(
  nodes: readonly NodeInstance[],
  targetIds: readonly string[],
  visible: boolean | null,
): NodeInstance[] | undefined {
  if (visible === null || targetIds.length < 2) return undefined;
  const targetSet = new Set(targetIds);
  const patches: ProjectedVisualNodePatch[] = nodes
    .filter((node) => targetSet.has(node.id) && node.visual.visible !== visible)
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
      if (nextNodes) draft.nodes = nextNodes;
      return {};
    },
  );
}
