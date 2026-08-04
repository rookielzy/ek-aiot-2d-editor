import { isPersistentCanvasToolCall } from "./schemas.js";

import type { AgentEditorToolCall } from "./schemas.js";

export function persistentCanvasToolTargetIds(toolCall: AgentEditorToolCall): string[] {
  if (!isPersistentCanvasToolCall(toolCall) || !("targetIds" in toolCall.arguments)) return [];
  return [...toolCall.arguments.targetIds].sort();
}

export function agentToolAffectedObjectCount(toolCall: AgentEditorToolCall): number {
  if (!isPersistentCanvasToolCall(toolCall)) return 0;
  return toolCall.name === "nodes.create" || toolCall.name === "pipes.create"
    ? 1
    : persistentCanvasToolTargetIds(toolCall).length;
}
