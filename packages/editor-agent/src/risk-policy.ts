import {
  agentToolAffectedObjectCount,
  isPersistentCanvasToolCall,
  persistentCanvasToolTargetIds,
  type ActionProposal,
  type AgentEditorToolCall,
  type PersistentCanvasToolCall,
  type PersistentCanvasToolName,
} from "@ek-aiot/agent-protocol";

export type AgentRiskDecision = "auto" | "approval_required" | "rejected";
export type AgentToolBaseRisk = "auto" | "approval_required";

export interface AgentRiskContext {
  documentObjectCount: number;
  documentRevision: number;
}

export interface AgentRiskAssessment {
  decision: AgentRiskDecision;
  baseRisk: AgentToolBaseRisk;
  affectedObjectCount: number;
  documentObjectCount: number;
  documentFraction: number;
  targetIds: string[];
  summary: string;
  reason?: "revision_changed" | "invalid_document_object_count";
}

export const AGENT_TOOL_BASE_RISKS: Readonly<Record<PersistentCanvasToolName, AgentToolBaseRisk>> =
  Object.freeze({
    "nodes.create": "auto",
    "pipes.create": "auto",
    "nodes.duplicate": "auto",
    "nodes.delete": "approval_required",
    "nodes.move": "auto",
    "nodes.transform": "auto",
    "nodes.set_name": "auto",
    "nodes.set_text": "auto",
    "nodes.set_appearance": "auto",
    "nodes.set_visibility": "auto",
    "nodes.reorder": "auto",
    "nodes.align": "auto",
    "nodes.distribute": "auto",
    "canvas.update_settings": "auto",
    "history.undo": "auto",
    "history.redo": "auto",
    "connections.create": "auto",
    "connections.promote": "auto",
    "connections.reconnect": "auto",
    "connections.reroute": "auto",
    "connections.create_branch": "auto",
    "motion.rotation.set": "auto",
    "motion.style.upsert": "auto",
    "motion.preset.apply": "auto",
    "motion.rule.delete": "approval_required",
    "motion.preset.save": "auto",
    "motion.batch.apply": "auto",
    "motion.sequence.apply": "auto",
    "motion.scenario.save": "auto",
  });

function expectedRevision(toolCall: PersistentCanvasToolCall): number {
  return toolCall.arguments.expectedRevision;
}

function impactSummary(toolCall: PersistentCanvasToolCall, affected: number): string {
  if (toolCall.name === "nodes.delete") return `将删除 ${affected} 个对象。`;
  if (toolCall.name === "motion.rule.delete") {
    const ruleLabel = toolCall.arguments.ruleId
      ? `${toolCall.arguments.ruleKind} (${toolCall.arguments.ruleId})`
      : toolCall.arguments.ruleKind;
    return `将删除对象 ${toolCall.arguments.targetId} 的动效规则 ${ruleLabel}。`;
  }
  if (toolCall.name === "motion.rotation.set") {
    return `将${toolCall.arguments.operation === "create" ? "创建" : "修改"}对象 ${toolCall.arguments.targetId} 的旋转动效规则。`;
  }
  if (toolCall.name === "motion.style.upsert") {
    return `将配置对象 ${toolCall.arguments.targetId} 的样式规则「${toolCall.arguments.rule.name}」。`;
  }
  if (toolCall.name === "motion.preset.apply") {
    return `将更新对象 ${toolCall.arguments.targetId} 的动效预设/模板配置。`;
  }
  if (toolCall.name === "motion.preset.save") {
    const kindLabel = toolCall.arguments.kind === "template" ? "共享模板" : "独立预设";
    return `将从对象 ${toolCall.arguments.sourceNodeId} 创建${kindLabel}「${toolCall.arguments.name}」。`;
  }
  if (toolCall.name === "motion.batch.apply") {
    return `将批量适配并应用动效至 ${affected} 个对象。`;
  }
  if (toolCall.name === "motion.sequence.apply") {
    const clearCount = toolCall.arguments.clearTargetIds?.length ?? 0;
    return clearCount > 0
      ? `将应用 ${toolCall.arguments.steps.length} 个模拟序列步骤并清除 ${clearCount} 个对象的现有步骤。`
      : `将应用 ${toolCall.arguments.steps.length} 个模拟序列步骤（影响 ${affected} 个对象）。`;
  }
  if (toolCall.name === "motion.scenario.save") {
    return toolCall.arguments.overwriteExisting
      ? `将覆盖保存模拟场景「${toolCall.arguments.name}」（${toolCall.arguments.frames.length} 帧）。`
      : `将保存模拟场景「${toolCall.arguments.name}」（${toolCall.arguments.frames.length} 帧）。`;
  }
  if (
    toolCall.name === "nodes.create" ||
    toolCall.name === "pipes.create" ||
    toolCall.name === "nodes.duplicate" ||
    toolCall.name === "connections.create" ||
    toolCall.name === "connections.promote" ||
    toolCall.name === "connections.create_branch"
  ) {
    return `将创建 ${affected} 个对象。`;
  }
  if (toolCall.name === "canvas.update_settings") return "将修改画布设置。";
  if (toolCall.name === "history.undo" || toolCall.name === "history.redo") {
    return "将执行历史操作。";
  }
  return `将修改 ${affected} 个对象。`;
}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function stableJson(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function evaluateAgentToolRisk(
  toolCall: AgentEditorToolCall,
  context: AgentRiskContext,
): AgentRiskAssessment {
  if (!isPersistentCanvasToolCall(toolCall)) {
    return {
      decision: "auto",
      baseRisk: "auto",
      affectedObjectCount: 0,
      documentObjectCount: context.documentObjectCount,
      documentFraction: 0,
      targetIds: [],
      summary: "该工具不会持久修改画布。",
    };
  }

  const baseRisk = AGENT_TOOL_BASE_RISKS[toolCall.name];
  const affected = agentToolAffectedObjectCount(toolCall);
  const targets = persistentCanvasToolTargetIds(toolCall);
  const validDocumentObjectCount =
    Number.isSafeInteger(context.documentObjectCount) && context.documentObjectCount >= 0;
  const fraction =
    validDocumentObjectCount && context.documentObjectCount > 0
      ? Math.min(1, affected / context.documentObjectCount)
      : 0;
  const assessment = {
    baseRisk,
    affectedObjectCount: affected,
    documentObjectCount: context.documentObjectCount,
    documentFraction: fraction,
    targetIds: targets,
    summary: impactSummary(toolCall, affected),
  };

  if (!validDocumentObjectCount) {
    return { ...assessment, decision: "rejected", reason: "invalid_document_object_count" };
  }
  if (expectedRevision(toolCall) !== context.documentRevision) {
    return { ...assessment, decision: "rejected", reason: "revision_changed" };
  }
  const largeChange = affected >= 10 || (affected >= 3 && fraction >= 0.25);
  const scenarioEscalation =
    (toolCall.name === "motion.sequence.apply" &&
      (toolCall.arguments.clearTargetIds?.length ?? 0) > 0) ||
    (toolCall.name === "motion.scenario.save" && toolCall.arguments.overwriteExisting === true);
  return {
    ...assessment,
    decision:
      baseRisk === "approval_required" || largeChange || scenarioEscalation
        ? "approval_required"
        : "auto",
  };
}

export function createActionProposal(
  toolCall: AgentEditorToolCall,
  context: AgentRiskContext,
  proposalId: string,
): ActionProposal {
  if (!isPersistentCanvasToolCall(toolCall)) {
    throw new Error("Only persistent canvas tools can create an Action Proposal.");
  }
  const assessment = evaluateAgentToolRisk(toolCall, context);
  if (assessment.decision !== "approval_required") {
    throw new Error("The tool call does not require an Action Proposal.");
  }
  return {
    proposalId,
    toolCallId: toolCall.toolCallId,
    toolName: toolCall.name,
    arguments: structuredClone(toolCall.arguments),
    targetIds: assessment.targetIds,
    impact: {
      affectedObjectCount: assessment.affectedObjectCount,
      documentObjectCount: assessment.documentObjectCount,
      documentFraction: assessment.documentFraction,
      summary: assessment.summary,
    },
    documentRevision: context.documentRevision,
  };
}

export function isActionProposalCurrent(
  proposal: ActionProposal,
  toolCall: AgentEditorToolCall,
  documentRevision: number,
): boolean {
  if (!isPersistentCanvasToolCall(toolCall)) return false;
  return (
    proposal.toolCallId === toolCall.toolCallId &&
    proposal.toolName === toolCall.name &&
    proposal.documentRevision === documentRevision &&
    stableJson(proposal.arguments as JsonValue) === stableJson(toolCall.arguments as JsonValue) &&
    stableJson(proposal.targetIds) === stableJson(persistentCanvasToolTargetIds(toolCall))
  );
}
