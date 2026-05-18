import type {
  AgentToolCatalog,
  AgentToolDefinition,
  CreateEditorAgentToolsOptions,
} from "../types";
import { createDiffTools } from "./diffTools";
import { createProposalTools } from "./proposalTools";
import { createReadTools } from "./readTools";
import { createValidateTools } from "./validateTools";

export function createEditorAgentTools(options: CreateEditorAgentToolsOptions): AgentToolCatalog {
  const tools: readonly AgentToolDefinition[] = [
    ...createReadTools(options),
    ...createValidateTools(options),
    ...createDiffTools(options),
    ...createProposalTools(options),
  ];
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  return {
    tools,
    getTool: (name) => byName.get(name),
  };
}
