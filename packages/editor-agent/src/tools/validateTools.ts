import { validateEditorDocumentForAgent } from "../validation/validateEditorDocumentForAgent";
import type { AgentToolDefinition, CreateEditorAgentToolsOptions } from "../types";

export function createValidateTools(
  options: CreateEditorAgentToolsOptions,
): AgentToolDefinition<object, unknown>[] {
  return [
    {
      name: "validate_editor_document",
      mcpCompatibleName: "validate_editor_document",
      description: "Run deterministic agent-safe lint checks for the current editor document.",
      mode: "read",
      risk: "none",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: { kind: "object" },
      execute: () => ({
        ok: true,
        validation: validateEditorDocumentForAgent({
          document: options.getDocument(),
          materials: options.getMaterials?.(),
          datasetMappedValuePreviews: options.getDatasetMappedValuePreviews?.(),
        }),
      }),
    },
  ];
}
