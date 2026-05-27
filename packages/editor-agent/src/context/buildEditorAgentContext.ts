import type { EditorDocument } from "@ek-aiot/2d-editor-core";

import { createAgentCapabilityMap } from "./capabilityMap";
import { buildCreationCatalog } from "./creationCatalog";
import {
  summarizeDocument,
  summarizeKnownMaterialTypes,
  summarizeNode,
  summarizeRuntimeDataset,
  summarizeUnresolvedMaterialTypes,
} from "./summarizeEditorDocument";
import type { AgentContextSummary, BuildEditorAgentContextOptions } from "../types";

function uniqueStrings(values: readonly string[] | undefined): string[] {
  if (!values) return [];
  return [
    ...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)),
  ].sort();
}

function selectNodes(
  document: EditorDocument,
  selectedNodeIds: readonly string[] | undefined,
  nodes: AgentContextSummary["nodes"],
): Pick<AgentContextSummary, "selectedNodes" | "missingSelectedNodeIds"> {
  if (!selectedNodeIds || selectedNodeIds.length === 0) {
    return { selectedNodes: [], missingSelectedNodeIds: [] };
  }

  const nodeIds = new Set(document.nodes.map((node) => node.id));
  const summariesById = new Map(nodes.map((node) => [node.id, node]));
  const selectedNodes: AgentContextSummary["selectedNodes"] = [];
  const missingSelectedNodeIds: string[] = [];

  for (const id of selectedNodeIds) {
    if (!nodeIds.has(id)) {
      missingSelectedNodeIds.push(id);
      continue;
    }

    const summary = summariesById.get(id);
    if (summary) selectedNodes.push(summary);
  }

  return { selectedNodes, missingSelectedNodeIds };
}

export function buildEditorAgentContext(
  options: BuildEditorAgentContextOptions,
): AgentContextSummary {
  const selectedNodeIds = options.selectedNodeIds ?? [];
  const nodes = options.document.nodes.map((node) => summarizeNode(node, options.materials));
  const selected = selectNodes(options.document, selectedNodeIds, nodes);
  const runtimeDatasetVariableNames = uniqueStrings(options.runtimeDatasetVariableNames);

  return {
    mode: options.mode ?? "unknown",
    document: summarizeDocument(options.document, selectedNodeIds),
    nodes,
    selectedNodes: selected.selectedNodes,
    missingSelectedNodeIds: selected.missingSelectedNodeIds,
    datasets: (options.document.runtimeDatasets ?? []).map((dataset) =>
      summarizeRuntimeDataset(dataset),
    ),
    runtimeDatasetVariables: {
      count: runtimeDatasetVariableNames.length,
      names: runtimeDatasetVariableNames,
    },
    materials: {
      supplied: Array.isArray(options.materials),
      total: options.materials?.length ?? 0,
      knownTypes: summarizeKnownMaterialTypes(options.materials),
      unresolvedTypes: summarizeUnresolvedMaterialTypes(nodes),
    },
    creationCatalog: buildCreationCatalog(options.materials),
    hostCatalog: options.hostCatalog,
    capabilities: createAgentCapabilityMap(),
  };
}
