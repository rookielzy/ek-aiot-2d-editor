import { createEditorAgentTools } from "@ek-aiot/2d-editor-agent";
import type { AgentToolCatalog } from "@ek-aiot/2d-editor-agent";

import type { DocumentStore } from "../store/documentStore";
import type { DocumentTarget } from "../store/documentTargets";
import { executeAgentTool, toDocumentMetadata } from "./toolResults";

export interface ReadToolInput extends DocumentTarget {
  includeDocument?: boolean;
  selectedNodeIds?: string[];
  mode?: "edit" | "preview" | "display" | "unknown";
  runtimeDatasetVariableNames?: string[];
}

export interface ReadToolDependencies {
  documentStore: DocumentStore;
}

function createCatalog(
  dependencies: ReadToolDependencies,
  input: ReadToolInput,
): {
  loaded: ReturnType<DocumentStore["load"]>;
  catalog: AgentToolCatalog;
} {
  const loaded = dependencies.documentStore.load(input);
  return {
    loaded,
    catalog: createEditorAgentTools({
      getDocument: () => loaded.document,
      getSelectedNodeIds: () => input.selectedNodeIds,
      getMode: () => input.mode,
      getRuntimeDatasetVariableNames: () => input.runtimeDatasetVariableNames,
      allowReadEditorDocument: input.includeDocument === true,
    }),
  };
}

export async function readEditorContext(
  dependencies: ReadToolDependencies,
  input: ReadToolInput,
): Promise<object> {
  const { loaded, catalog } = createCatalog(dependencies, input);
  const result = await executeAgentTool(catalog.getTool("read_editor_context"), {});
  return { ok: true, document: toDocumentMetadata(loaded), result };
}

export async function readEditorDocument(
  dependencies: ReadToolDependencies,
  input: ReadToolInput,
): Promise<object> {
  const { loaded, catalog } = createCatalog(dependencies, input);
  const result = await executeAgentTool(catalog.getTool("read_editor_document"), {});
  return { ok: true, document: toDocumentMetadata(loaded), result };
}

export async function listEditorNodes(
  dependencies: ReadToolDependencies,
  input: ReadToolInput,
): Promise<object> {
  const { loaded, catalog } = createCatalog(dependencies, input);
  const result = await executeAgentTool(catalog.getTool("list_nodes"), {});
  return { ok: true, document: toDocumentMetadata(loaded), result };
}

export async function collectRequiredBindingKeys(
  dependencies: ReadToolDependencies,
  input: ReadToolInput,
): Promise<object> {
  const { loaded, catalog } = createCatalog(dependencies, input);
  const result = await executeAgentTool(catalog.getTool("collect_required_binding_keys"), {});
  return { ok: true, document: toDocumentMetadata(loaded), result };
}

export function readEditorCapabilities(): object {
  const catalog = createEditorAgentTools({
    getDocument: () => {
      throw new Error("Capability metadata does not load documents");
    },
  });
  return {
    ok: true,
    tools: catalog.tools.map((tool) => ({
      name: tool.name,
      mcpCompatibleName: tool.mcpCompatibleName,
      description: tool.description,
      mode: tool.mode,
      risk: tool.risk,
      requiresApproval: tool.requiresApproval,
      returnsSensitiveData: tool.returnsSensitiveData,
      input: tool.input,
    })),
    capabilities: {
      modelRuntime: false,
      liveApply: false,
      mcpTransport: true,
    },
  };
}
