import type { EditorDocument, NodeInstance } from "@ek-aiot/2d-editor-core";

import { compareStableText } from "../internal/stable-order";
import { canonicalJsonString } from "./hash";
import type { PlanImpactSummary } from "./types";

function byId(document: EditorDocument): Map<string, NodeInstance> {
  return new Map(document.nodes.map((node) => [node.id, node]));
}

function sorted(values: Iterable<string>): string[] {
  return [...values].sort(compareStableText);
}

function bindingKeys(document: EditorDocument): Set<string> {
  return new Set(
    document.nodes.flatMap((node) =>
      node.businessData.dataBindings.map((binding) => `${node.id}\u0000${binding.id}`),
    ),
  );
}

function bindingItems(keys: Iterable<string>) {
  return sorted(keys).map((key) => {
    const [nodeId = "", bindingId = ""] = key.split("\u0000");
    return { nodeId, bindingId };
  });
}

export function buildPlanImpactSummary(input: {
  readonly before: EditorDocument;
  readonly after: EditorDocument;
  readonly defaultsApplied: readonly string[];
  readonly warnings: readonly string[];
  readonly bindingOverwriteKeys: ReadonlySet<string>;
}): PlanImpactSummary {
  const beforeById = byId(input.before);
  const afterById = byId(input.after);
  const created = input.after.nodes.filter((node) => !beforeById.has(node.id));
  const deleted = input.before.nodes.filter((node) => !afterById.has(node.id));
  const createdNodeIds = sorted(
    created.filter((node) => !node.connectionData).map((node) => node.id),
  );
  const deletedNodeIds = sorted(
    deleted.filter((node) => !node.connectionData).map((node) => node.id),
  );
  const modifiedNodeIds = sorted(
    input.after.nodes
      .filter((node) => {
        const previous = beforeById.get(node.id);
        return (
          previous &&
          !node.connectionData &&
          !previous.connectionData &&
          canonicalJsonString(previous) !== canonicalJsonString(node)
        );
      })
      .map((node) => node.id),
  );
  const createdConnectionIds = sorted(
    created.filter((node) => node.connectionData).map((node) => node.id),
  );
  const deletedConnectionIds = sorted(
    deleted.filter((node) => node.connectionData).map((node) => node.id),
  );
  const deletedNodeSet = new Set(deletedNodeIds);
  const cascadedPipeIds = sorted(
    deleted
      .filter(
        (node) =>
          node.connectionData &&
          (deletedNodeSet.has(node.connectionData.source.nodeId) ||
            deletedNodeSet.has(node.connectionData.target.nodeId)),
      )
      .map((node) => node.id),
  );
  const beforeBindings = bindingKeys(input.before);
  const afterBindings = bindingKeys(input.after);
  const upsertedBindingKeys = new Set(
    [...afterBindings].filter((key) => {
      if (!beforeBindings.has(key)) return true;
      const [nodeId, bindingId] = key.split("\u0000");
      const previous = beforeById
        .get(nodeId ?? "")
        ?.businessData.dataBindings.find((binding) => binding.id === bindingId);
      const next = afterById
        .get(nodeId ?? "")
        ?.businessData.dataBindings.find((binding) => binding.id === bindingId);
      return canonicalJsonString(previous) !== canonicalJsonString(next);
    }),
  );
  const deletedBindingKeys = new Set([...beforeBindings].filter((key) => !afterBindings.has(key)));
  const pendingBindingIds = sorted(
    input.after.nodes.flatMap((node) =>
      (node.businessData.pendingBindings ?? [])
        .filter(
          (binding) =>
            !(beforeById.get(node.id)?.businessData.pendingBindings ?? []).some(
              (previous) => previous.id === binding.id,
            ),
        )
        .map((binding) => binding.id),
    ),
  );
  return {
    createdNodeIds,
    modifiedNodeIds,
    deletedNodeIds,
    createdConnectionIds,
    deletedConnectionIds,
    upsertedBindings: bindingItems(upsertedBindingKeys),
    deletedBindings: bindingItems(deletedBindingKeys),
    cascadedPipeIds,
    pendingBindingIds,
    defaultsApplied: [...input.defaultsApplied],
    warnings: [...input.warnings],
    requiresEnhancedConfirmation:
      deletedNodeIds.length > 0 ||
      deletedBindingKeys.size > 0 ||
      input.bindingOverwriteKeys.size > 0 ||
      cascadedPipeIds.length > 0,
  };
}
