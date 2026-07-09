import type { AgentValidationIssue, AgentUnresolvedItem } from "./types";
import type { AgentProposalStep } from "./proposal";

export interface AgentDomainDiffItem {
  id: string;
  stepId?: string;
  safeSummary: string;
  targetId?: string;
  before?: string;
  after?: string;
  riskCodes?: string[];
  issueCodes?: string[];
}

export interface AgentDomainDiff {
  createdNodes: AgentDomainDiffItem[];
  movedNodes: AgentDomainDiffItem[];
  createdPipes: AgentDomainDiffItem[];
  reconnectedPipes: AgentDomainDiffItem[];
  textChanges: AgentDomainDiffItem[];
  nameChanges: AgentDomainDiffItem[];
  deviceInfoChanges: AgentDomainDiffItem[];
  unresolved: AgentDomainDiffItem[];
  risks: AgentDomainDiffItem[];
}

function nodeRefTargetId(
  ref: { kind: "existing"; nodeId: string } | { kind: "created"; clientRef: string },
): string {
  return ref.kind === "existing" ? ref.nodeId : ref.clientRef;
}

function issueToDiffItem(issue: AgentValidationIssue, index: number): AgentDomainDiffItem {
  return {
    id: `issue-${index}`,
    safeSummary: issue.safeSummary,
    targetId: issue.path,
    issueCodes: [issue.code],
  };
}

function unresolvedToDiffItem(item: AgentUnresolvedItem, index: number): AgentDomainDiffItem {
  return {
    id: `unresolved-${index}`,
    safeSummary: item.safeSummary,
    targetId: item.targetId,
    issueCodes: [item.code],
  };
}

export function createEmptyAgentDomainDiff(): AgentDomainDiff {
  return {
    createdNodes: [],
    movedNodes: [],
    createdPipes: [],
    reconnectedPipes: [],
    textChanges: [],
    nameChanges: [],
    deviceInfoChanges: [],
    unresolved: [],
    risks: [],
  };
}

export function buildAgentDomainDiff(params: {
  steps: readonly AgentProposalStep[];
  validationIssues: readonly AgentValidationIssue[];
  unresolved: readonly AgentUnresolvedItem[];
  warnings: readonly AgentValidationIssue[];
}): AgentDomainDiff {
  const diff = createEmptyAgentDomainDiff();

  for (const step of params.steps) {
    switch (step.kind) {
      case "create_material_node":
        diff.createdNodes.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: step.clientRef,
          after: step.materialType,
          safeSummary: `Create material node "${step.materialType}".`,
        });
        break;
      case "move_node":
        diff.movedNodes.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: step.nodeId,
          before: `${step.from.x},${step.from.y}`,
          after: `${step.toVisualTopLeft.x},${step.toVisualTopLeft.y}`,
          safeSummary: `Move node "${step.nodeId}".`,
        });
        break;
      case "create_pipe":
        diff.createdPipes.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: step.endpointNodeRefs
            ? `${nodeRefTargetId(step.endpointNodeRefs.from)} -> ${nodeRefTargetId(
                step.endpointNodeRefs.to,
              )}`
            : undefined,
          after: `${step.points.length} points`,
          safeSummary: "Create pipe.",
        });
        break;
      case "reconnect_pipe":
        diff.reconnectedPipes.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: step.pipeId,
          after: `${step.points.length} points`,
          safeSummary: `Reconnect pipe "${step.pipeId}".`,
        });
        break;
      case "set_node_text":
        diff.textChanges.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: nodeRefTargetId(step.nodeRef),
          before: step.from,
          after: step.to,
          safeSummary: `Update text for "${nodeRefTargetId(step.nodeRef)}".`,
        });
        break;
      case "set_node_name":
        diff.nameChanges.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: nodeRefTargetId(step.nodeRef),
          before: step.from,
          after: step.to,
          safeSummary: `Rename node "${nodeRefTargetId(step.nodeRef)}".`,
        });
        break;
      case "set_device_info":
        diff.deviceInfoChanges.push({
          id: step.stepId,
          stepId: step.stepId,
          targetId: nodeRefTargetId(step.nodeRef),
          before: `${step.from.deviceId ?? ""}:${step.from.deviceName ?? ""}`,
          after: `${step.to.deviceId}:${step.to.deviceName}`,
          safeSummary: `Update device info for "${nodeRefTargetId(step.nodeRef)}".`,
        });
        break;
    }
  }

  diff.unresolved = params.unresolved.map((item, index) => unresolvedToDiffItem(item, index));
  diff.risks = [...params.validationIssues, ...params.warnings].map((item, index) =>
    issueToDiffItem(item, index),
  );
  return diff;
}
