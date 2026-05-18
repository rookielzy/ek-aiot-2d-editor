import { collectRequiredBindingKeys } from "@ek-aiot/2d-editor-core";

import { buildEditorAgentContext } from "../context/buildEditorAgentContext";
import { sanitizeEditorDocumentForAgent, summarizeNode } from "../context/summarizeEditorDocument";
import type {
  AgentToolDefinition,
  BuildEditorAgentContextOptions,
  CreateEditorAgentToolsOptions,
} from "../types";

function buildContextOptions(
  options: CreateEditorAgentToolsOptions,
): BuildEditorAgentContextOptions {
  return {
    document: options.getDocument(),
    selectedNodeIds: options.getSelectedNodeIds?.(),
    materials: options.getMaterials?.(),
    mode: options.getMode?.(),
    runtimeDatasetVariableNames: options.getRuntimeDatasetVariableNames?.(),
    datasetMappedValuePreviews: options.getDatasetMappedValuePreviews?.(),
    hostCatalog: options.getHostCatalog?.(),
  };
}

export function createReadTools(
  options: CreateEditorAgentToolsOptions,
): AgentToolDefinition<object, unknown>[] {
  return [
    {
      name: "read_editor_context",
      mcpCompatibleName: "read_editor_context",
      description: "Return a compact prompt-safe summary of the current editor document.",
      mode: "read",
      risk: "none",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: { kind: "object" },
      execute: () => ({ ok: true, context: buildEditorAgentContext(buildContextOptions(options)) }),
    },
    {
      name: "read_editor_document",
      mcpCompatibleName: "read_editor_document",
      description: "Return a sanitized full editor document when the host explicitly enables it.",
      mode: "read",
      risk: "low",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: { kind: "object" },
      execute: () => {
        if (options.allowReadEditorDocument !== true) {
          return {
            ok: false,
            code: "read-document-disabled",
            message: "Full document read is disabled by host options.",
          };
        }
        return { ok: true, document: sanitizeEditorDocumentForAgent(options.getDocument()) };
      },
    },
    {
      name: "list_nodes",
      mcpCompatibleName: "list_nodes",
      description: "Return compact node inventory with binding and pipe flow summaries.",
      mode: "read",
      risk: "none",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: { kind: "object" },
      execute: () => {
        const document = options.getDocument();
        const materials = options.getMaterials?.();
        const selectedIds = new Set(options.getSelectedNodeIds?.() ?? []);
        return {
          ok: true,
          nodes: document.nodes.map((node) => ({
            ...summarizeNode(node, materials),
            selected: selectedIds.has(node.id),
          })),
        };
      },
    },
    {
      name: "collect_required_binding_keys",
      mcpCompatibleName: "collect_required_binding_keys",
      description:
        "Collect runtime binding keys required by data bindings, visual rules and pipe flow.",
      mode: "read",
      risk: "none",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: { kind: "object" },
      execute: () => {
        const keys = collectRequiredBindingKeys(options.getDocument());
        return { ok: true, count: keys.length, keys };
      },
    },
  ];
}
