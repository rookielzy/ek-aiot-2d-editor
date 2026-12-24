import { isPersistentCanvasToolCall } from "./schemas.js";

import type { AgentEditorToolCall } from "./schemas.js";

export function persistentCanvasToolTargetIds(toolCall: AgentEditorToolCall): string[] {
  if (!isPersistentCanvasToolCall(toolCall)) return [];
  if ("targetIds" in toolCall.arguments) return [...toolCall.arguments.targetIds].sort();
  if ("targetId" in toolCall.arguments) return [toolCall.arguments.targetId];
  if (toolCall.name === "motion.preset.save") return [toolCall.arguments.sourceNodeId];
  if (toolCall.name === "motion.sequence.apply") {
    return [
      ...new Set([
        ...toolCall.arguments.steps.map((step) => step.targetId),
        ...(toolCall.arguments.clearTargetIds ?? []),
      ]),
    ].sort();
  }
  if (toolCall.name === "motion.scenario.save") return [];
  if (toolCall.name === "connections.create") {
    return [
      ...new Set([toolCall.arguments.source.nodeId, toolCall.arguments.target.nodeId]),
    ].sort();
  }
  if (toolCall.name === "connections.promote") {
    return [
      ...new Set([
        toolCall.arguments.visualPipeNodeId,
        toolCall.arguments.source.nodeId,
        toolCall.arguments.target.nodeId,
      ]),
    ].sort();
  }
  if (toolCall.name === "connections.reconnect") {
    return [toolCall.arguments.connectionId, toolCall.arguments.replacement.nodeId].sort();
  }
  if (toolCall.name === "connections.reroute") return [toolCall.arguments.connectionId];
  if (toolCall.name === "connections.create_branch") {
    return [
      ...new Set(
        toolCall.arguments.connections.flatMap((connection) =>
          [connection.source, connection.target].flatMap((endpoint) =>
            endpoint.kind === "external" ? [endpoint.nodeId] : [],
          ),
        ),
      ),
    ].sort();
  }
  return [];
}

export function agentToolAffectedObjectCount(toolCall: AgentEditorToolCall): number {
  if (!isPersistentCanvasToolCall(toolCall)) return 0;
  if (
    toolCall.name === "nodes.create" ||
    toolCall.name === "pipes.create" ||
    toolCall.name === "motion.scenario.save"
  ) {
    return 1;
  }
  const targetCount = persistentCanvasToolTargetIds(toolCall).length;
  if (toolCall.name === "connections.create" || toolCall.name === "connections.promote") {
    return targetCount + 2;
  }
  if (toolCall.name === "connections.reconnect" || toolCall.name === "connections.reroute") {
    return targetCount + 1;
  }
  if (toolCall.name === "connections.create_branch") {
    return targetCount + 1 + toolCall.arguments.connections.length * 2;
  }
  return targetCount;
}
