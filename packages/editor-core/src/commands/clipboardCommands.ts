import { EditorSchemaVersion, type NodeInstance } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateUniqueCommandIdentity,
  commandInputTypeError,
  hasValidIdentityNamespace,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import { cloneAndFreezeJsonValue, validateEditorDocument } from "./documentValue";
import { cloneNodeInstance, normalizeEditorDocument } from "./documentOperations";
import { canonicalizeCommandTargetIds } from "./spatialCommandSupport";
import type { DeepReadonly, DocumentCommand } from "./types";

export const PASTE_OFFSET_STEP = 24;

const VALIDATION_CANVAS = {
  sizeMode: "fit",
  fixedSize: { width: 1280, height: 720 },
  backgroundColor: "#ffffff",
  grid: {
    enabled: true,
    size: 24,
    color: "#e2e8f0",
    opacity: 1,
    strokeWidth: 1,
  },
} as const;

type PasteNodeIntentValue = JsonIntentProjection<NodeInstance>;

export interface PasteNodesCommandInput {
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly pasteCount: number;
}

export type PasteNodesCommandOutput = {
  readonly nodeIds: string[];
};

export interface DeleteNodesCommandInput {
  readonly targetIds: readonly string[];
}

type PasteNodesIntent = {
  readonly nodes: PasteNodeIntentValue[];
};

type DeleteNodesIntent = {
  readonly targetIds: string[];
};

function requirePasteOffset(pasteCount: number): number {
  if (!Number.isSafeInteger(pasteCount) || pasteCount < 0) {
    throw commandInputTypeError("paste count", "expected a non-negative safe integer");
  }
  const offset = PASTE_OFFSET_STEP * (pasteCount + 1);
  if (!Number.isSafeInteger(offset)) {
    throw commandInputTypeError("paste count", "produces an unsafe paste offset");
  }
  return offset;
}

function requireCanonicalClipboardNodes(
  nodes: readonly DeepReadonly<NodeInstance>[],
): NodeInstance[] {
  if (!Array.isArray(nodes)) {
    throw commandInputTypeError("clipboard nodes", "expected an array");
  }

  const isolated = cloneAndFreezeJsonValue(nodes as unknown);
  if (!isolated.ok) {
    throw commandInputTypeError(
      "clipboard nodes",
      `${isolated.error.category} at ${isolated.error.path}: ${isolated.error.message}`,
    );
  }

  const validation = validateEditorDocument({
    schemaVersion: EditorSchemaVersion,
    canvas: VALIDATION_CANVAS,
    nodes: isolated.value,
  });
  if (!validation.ok) {
    throw commandInputTypeError(
      "clipboard nodes",
      `${validation.error.category} at ${validation.error.path}: ${validation.error.message}`,
    );
  }

  return normalizeEditorDocument(validation.value).nodes;
}

export function projectPasteNodesIntent(input: PasteNodesCommandInput): PasteNodesIntent {
  const nodes = requireCanonicalClipboardNodes(input.nodes);
  const offset = requirePasteOffset(input.pasteCount);
  if (nodes.length === 0) return { nodes: [] };

  const unavailableNodeIds = new Set(nodes.map((node) => node.id));
  const pastedNodeIdBySourceId = new Map<string, string>();
  const clones = nodes.map((sourceNode) => {
    const clone = cloneNodeInstance(sourceNode);
    clone.id = allocateUniqueCommandIdentity("Pasted node ID", unavailableNodeIds);
    pastedNodeIdBySourceId.set(sourceNode.id, clone.id);

    const unavailableBindingIds = new Set(
      [
        ...sourceNode.businessData.dataBindings,
        ...(sourceNode.businessData.pendingBindings ?? []),
      ].map((binding) => binding.id),
    );
    clone.businessData.dataBindings = clone.businessData.dataBindings.map((binding) => ({
      ...binding,
      id: allocateUniqueCommandIdentity("Pasted binding ID", unavailableBindingIds),
    }));
    if (clone.businessData.pendingBindings) {
      clone.businessData.pendingBindings = clone.businessData.pendingBindings.map((binding) => ({
        ...binding,
        id: allocateUniqueCommandIdentity("Pasted binding ID", unavailableBindingIds),
      }));
    }

    if (clone.runtimeStyle?.visualRules) {
      const unavailableRuleIds = new Set(
        sourceNode.runtimeStyle?.visualRules?.map((rule) => rule.id) ?? [],
      );
      clone.runtimeStyle = {
        visualRules: clone.runtimeStyle.visualRules.map((rule) => ({
          ...rule,
          id: allocateUniqueCommandIdentity("Pasted visual rule ID", unavailableRuleIds),
        })),
      };
    }

    clone.visual = {
      ...clone.visual,
      x: clone.visual.x + offset,
      y: clone.visual.y + offset,
    };
    return clone;
  });

  clones.forEach((clone) => {
    if (!clone.connectionData) return;
    const sourceNodeId = pastedNodeIdBySourceId.get(clone.connectionData.source.nodeId);
    const targetNodeId = pastedNodeIdBySourceId.get(clone.connectionData.target.nodeId);
    if (!sourceNodeId || !targetNodeId) return;
    clone.connectionData.source.nodeId = sourceNodeId;
    clone.connectionData.target.nodeId = targetNodeId;
  });

  return { nodes: clones };
}

function hasValidPastePlan(nodes: readonly DeepReadonly<NodeInstance>[]): boolean {
  if (nodes.length === 0 || !hasValidIdentityNamespace(nodes)) return false;
  return nodes.every(
    (node) =>
      hasValidIdentityNamespace(node.businessData.dataBindings) &&
      hasValidIdentityNamespace(node.businessData.pendingBindings ?? []) &&
      hasValidIdentityNamespace(node.runtimeStyle?.visualRules ?? []),
  );
}

function resolveZIndex(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

export function resolveNodesWithPastedNodes(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<PasteNodesIntent>,
): NodeInstance[] | undefined {
  if (!hasValidPastePlan(intent.nodes)) return undefined;

  const existingNodeIds = new Set(nodes.map((node) => node.id));
  if (intent.nodes.some((node) => existingNodeIds.has(node.id))) return undefined;

  const maxZIndex = nodes.reduce(
    (currentMax, node) => Math.max(currentMax, resolveZIndex(node.visual.zIndex)),
    -1,
  );
  const pastedNodes = intent.nodes.map((intentNode, index) => {
    const node = cloneNodeInstance(intentNode);
    node.visual.zIndex = maxZIndex + index + 1;
    return node;
  });
  return [...nodes, ...pastedNodes];
}

function projectDeleteNodesIntent(input: DeleteNodesCommandInput): DeleteNodesIntent {
  return { targetIds: canonicalizeCommandTargetIds(input.targetIds) };
}

export function resolveNodesWithDeletedTargets(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<DeleteNodesIntent>,
): NodeInstance[] | undefined {
  if (intent.targetIds.length === 0) return undefined;
  const targetIds = new Set(intent.targetIds);
  const nextNodes = nodes.filter(
    (node) =>
      !targetIds.has(node.id) &&
      !(
        node.connectionData &&
        (targetIds.has(node.connectionData.source.nodeId) ||
          targetIds.has(node.connectionData.target.nodeId))
      ),
  );
  return nextNodes.length === nodes.length ? undefined : nextNodes;
}

export function createPasteNodesCommand(
  input: PasteNodesCommandInput,
): DocumentCommand<PasteNodesCommandOutput> {
  const intent = projectPasteNodesIntent(input);
  return issueDocumentCommand({ type: "node.paste" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithPastedNodes(draft.nodes, frozenIntent);
    if (!nextNodes) return {};
    const nodeIds = frozenIntent.nodes.map((node) => node.id);
    draft.nodes = nextNodes;
    return {
      output: { nodeIds },
      selectionHint: { kind: "replace", nodeIds },
    };
  });
}

export function createDeleteNodesCommand(input: DeleteNodesCommandInput): DocumentCommand {
  const intent = projectDeleteNodesIntent(input);
  return issueDocumentCommand({ type: "node.delete" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithDeletedTargets(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}
