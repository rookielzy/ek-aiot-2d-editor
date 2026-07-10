import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  agentRuntimeProtocolVersion,
  applyAgentProposalToDocument,
  buildAgentCanvasContext,
  canvasIntentIrVersion,
  checkAgentRuntimeCompatibility,
  collectUnsafeAgentRuntimePayloadIssues,
  compileAgentProposal,
  sanitizeAgentSafeSummary,
  sanitizeAgentTimelineEvent,
  type AgentCanvasTarget,
  type AgentContextBudgetPolicy,
  type AgentContextRedactionPolicy,
  type AgentDeviceInfoValidationPolicy,
  type AgentDomainDiff,
  type AgentDomainDiffItem,
  type AgentProposal,
  type AgentProposalApplySummary,
  type AgentRuntimeClient,
  type AgentRuntimeError,
  type AgentSafeSummaryBudgetPolicy,
  type AgentSkippedSummary,
  type AgentTimelineEvent,
  type AgentTimelinePhase,
  type AgentTimelineStatus,
  type AgentTimelineToolSummary,
  type AgentUnresolvedItem,
  type AgentValidationIssue,
  type ApplyAgentProposalResult,
} from "@ek-aiot/2d-editor-core";

import { ApplyDocumentHistoryPolicy } from "../controller/editorController";
import { useEditorController, useEditorSnapshot } from "./useEditorController";

export type AgentReviewStatus =
  | "idle"
  | "running"
  | "partial_proposal"
  | "proposal_ready"
  | "not_configured"
  | "agent_runtime_incompatible"
  | "provider_error"
  | "apply_failed"
  | "stale"
  | "applied"
  | "rejected";

export type AgentReviewApplyDisabledReason =
  | "readonly"
  | "running"
  | "stale"
  | "status"
  | "malformed"
  | "empty"
  | "unsafe"
  | null;

export interface UseAgentReviewOptions {
  runtime?: AgentRuntimeClient | null;
  locale?: string;
  editable?: boolean;
  agentTarget?: AgentCanvasTarget | null;
  contextRedactionPolicy?: AgentContextRedactionPolicy;
  contextBudgetPolicy?: Partial<AgentContextBudgetPolicy>;
  safeSummaryBudgetPolicy?: Partial<AgentSafeSummaryBudgetPolicy>;
  deviceInfoPolicy?: Partial<AgentDeviceInfoValidationPolicy>;
  extraContext?: readonly unknown[];
}

export interface AgentReviewController {
  prompt: string;
  status: AgentReviewStatus;
  target: AgentCanvasTarget | null;
  timeline: AgentTimelineEvent[];
  proposal: AgentProposal | null;
  runtimeErrors: AgentRuntimeError[];
  validationIssues: AgentValidationIssue[];
  warnings: AgentValidationIssue[];
  unresolved: AgentUnresolvedItem[];
  skipped: AgentSkippedSummary[];
  applySummary: AgentProposalApplySummary | null;
  canRun: boolean;
  canApply: boolean;
  applyDisabledReason: AgentReviewApplyDisabledReason;
  setPrompt: (value: string) => void;
  reset: () => void;
  run: () => Promise<void>;
  confirm: () => ApplyAgentProposalResult | null;
  reject: () => void;
}

type UnknownRecord = Record<string, unknown>;

type NormalizedRuntimeResponseValue = {
  agentRuntimeProtocolVersion: unknown;
  canvasIntentIrVersion: unknown;
  timeline: AgentTimelineEvent[];
  candidateIntents: readonly unknown[];
  unresolved: AgentUnresolvedItem[];
  errors: AgentRuntimeError[];
};

type NormalizedRuntimeResponse =
  | { ok: true; response: NormalizedRuntimeResponseValue }
  | { ok: false; issues: AgentValidationIssue[] };

const timelinePhases = new Set<AgentTimelinePhase>([
  "read_context",
  "match_materials",
  "generate_layout",
  "validate_scope",
  "build_proposal",
  "provider_call",
]);

const timelineStatuses = new Set<AgentTimelineStatus>([
  "pending",
  "running",
  "completed",
  "warning",
  "error",
]);

const unresolvedTargetKinds = new Set(["node", "pipe", "material", "context", "prompt"]);
const applyableReviewStatuses = new Set<AgentReviewStatus>([
  "proposal_ready",
  "partial_proposal",
  "apply_failed",
]);

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function malformedIssue(path: string, expected: string): AgentValidationIssue {
  return {
    code: "invalid_intent_shape",
    severity: "error",
    path,
    expected,
    safeSummary: `Agent runtime response was malformed at "${path}".`,
  };
}

function emptyTargetIssue(): AgentValidationIssue {
  return {
    code: "empty_target",
    severity: "warning",
    safeSummary: "Agent target selection is empty; choose a target before running the proposal.",
  };
}

function unsafeVisibleIssue(path: string): AgentValidationIssue {
  return {
    code: "unsafe_raw_field",
    severity: "error",
    path,
    safeSummary: `Agent visible summary contained unsafe content at "${path}" and was hidden.`,
  };
}

function normalizeToolSummary(value: unknown): AgentTimelineToolSummary | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return null;
  if (typeof value.toolName !== "string") return null;

  const tool: AgentTimelineToolSummary = { toolName: value.toolName };

  if (value.inputSummary !== undefined) {
    if (typeof value.inputSummary !== "string") return null;
    tool.inputSummary = value.inputSummary;
  }
  if (value.outputSummary !== undefined) {
    if (typeof value.outputSummary !== "string") return null;
    tool.outputSummary = value.outputSummary;
  }
  if (value.outputCount !== undefined) {
    if (!isFiniteNumber(value.outputCount)) return null;
    tool.outputCount = value.outputCount;
  }
  if (value.validationIssueCount !== undefined) {
    if (!isFiniteNumber(value.validationIssueCount)) return null;
    tool.validationIssueCount = value.validationIssueCount;
  }
  if (value.unresolvedCount !== undefined) {
    if (!isFiniteNumber(value.unresolvedCount)) return null;
    tool.unresolvedCount = value.unresolvedCount;
  }

  return tool;
}

function normalizeTimelineEvent(
  value: unknown,
  index: number,
): AgentTimelineEvent | AgentValidationIssue {
  if (!isRecord(value)) return malformedIssue(`timeline[${index}]`, "object");
  if (typeof value.id !== "string") return malformedIssue(`timeline[${index}].id`, "string");
  if (typeof value.phase !== "string" || !timelinePhases.has(value.phase as AgentTimelinePhase)) {
    return malformedIssue(`timeline[${index}].phase`, "known timeline phase");
  }
  if (
    typeof value.status !== "string" ||
    !timelineStatuses.has(value.status as AgentTimelineStatus)
  ) {
    return malformedIssue(`timeline[${index}].status`, "known timeline status");
  }
  if (typeof value.safeSummary !== "string") {
    return malformedIssue(`timeline[${index}].safeSummary`, "string");
  }

  const tool = normalizeToolSummary(value.tool);
  if (tool === null) return malformedIssue(`timeline[${index}].tool`, "tool summary");

  return {
    id: value.id,
    phase: value.phase as AgentTimelinePhase,
    status: value.status as AgentTimelineStatus,
    safeSummary: value.safeSummary,
    tool,
  };
}

function normalizeRuntimeError(
  value: unknown,
  index: number,
): AgentRuntimeError | AgentValidationIssue {
  if (!isRecord(value)) return malformedIssue(`errors[${index}]`, "object");
  if (typeof value.code !== "string") return malformedIssue(`errors[${index}].code`, "string");
  if (typeof value.safeSummary !== "string") {
    return malformedIssue(`errors[${index}].safeSummary`, "string");
  }
  if (value.retryable !== undefined && typeof value.retryable !== "boolean") {
    return malformedIssue(`errors[${index}].retryable`, "boolean");
  }
  return {
    code: value.code,
    safeSummary: value.safeSummary,
    retryable: value.retryable === undefined ? undefined : value.retryable,
  };
}

function normalizeUnresolved(
  value: unknown,
  index: number,
): AgentUnresolvedItem | AgentValidationIssue {
  if (!isRecord(value)) return malformedIssue(`unresolved[${index}]`, "object");
  if (typeof value.code !== "string") return malformedIssue(`unresolved[${index}].code`, "string");
  if (typeof value.safeSummary !== "string") {
    return malformedIssue(`unresolved[${index}].safeSummary`, "string");
  }
  if (value.targetId !== undefined && typeof value.targetId !== "string") {
    return malformedIssue(`unresolved[${index}].targetId`, "string");
  }
  if (
    value.targetKind !== undefined &&
    (typeof value.targetKind !== "string" || !unresolvedTargetKinds.has(value.targetKind))
  ) {
    return malformedIssue(`unresolved[${index}].targetKind`, "known target kind");
  }

  return {
    code: value.code,
    safeSummary: value.safeSummary,
    targetId: typeof value.targetId === "string" ? value.targetId : undefined,
    targetKind:
      typeof value.targetKind === "string"
        ? (value.targetKind as AgentUnresolvedItem["targetKind"])
        : undefined,
  };
}

function normalizeAgentRuntimeResponse(value: unknown): NormalizedRuntimeResponse {
  if (!isRecord(value)) return { ok: false, issues: [malformedIssue("response", "object")] };

  const requiredFields = [
    "agentRuntimeProtocolVersion",
    "canvasIntentIrVersion",
    "timeline",
    "candidateIntents",
    "unresolved",
    "errors",
  ];
  for (const field of requiredFields) {
    if (!Object.hasOwn(value, field)) {
      return { ok: false, issues: [malformedIssue(field, "present")] };
    }
  }
  if (!Array.isArray(value.timeline)) {
    return { ok: false, issues: [malformedIssue("timeline", "array")] };
  }
  if (!Array.isArray(value.candidateIntents)) {
    return { ok: false, issues: [malformedIssue("candidateIntents", "array")] };
  }
  if (!Array.isArray(value.unresolved)) {
    return { ok: false, issues: [malformedIssue("unresolved", "array")] };
  }
  if (!Array.isArray(value.errors)) {
    return { ok: false, issues: [malformedIssue("errors", "array")] };
  }

  const issues: AgentValidationIssue[] = [];
  const timeline: AgentTimelineEvent[] = [];
  for (const [index, item] of value.timeline.entries()) {
    const event = normalizeTimelineEvent(item, index);
    if ("code" in event) issues.push(event);
    else timeline.push(event);
  }

  const errors: AgentRuntimeError[] = [];
  for (const [index, item] of value.errors.entries()) {
    const error = normalizeRuntimeError(item, index);
    if ("severity" in error) issues.push(error);
    else errors.push(error);
  }

  const unresolved: AgentUnresolvedItem[] = [];
  for (const [index, item] of value.unresolved.entries()) {
    const next = normalizeUnresolved(item, index);
    if ("severity" in next) issues.push(next);
    else unresolved.push(next);
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    response: {
      agentRuntimeProtocolVersion: value.agentRuntimeProtocolVersion,
      canvasIntentIrVersion: value.canvasIntentIrVersion,
      timeline,
      candidateIntents: value.candidateIntents,
      unresolved,
      errors,
    },
  };
}

function stripControlCharacters(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    const control =
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127;
    out += control ? " " : char;
  }
  return out;
}

function containsUnsafeVisibleText(value: string, rawPrompt: string): boolean {
  const prompt = rawPrompt.trim();
  if (prompt.length >= 4 && value.includes(prompt)) return true;
  return (
    /\bRAW[_ -]?PROVIDER[_ -]?RESPONSE\b/i.test(value) ||
    /\bchain[-_\s]?of[-_\s]?thought\b/i.test(value) ||
    /\breasoning\b/i.test(value) ||
    /\bBearer\s+[A-Za-z0-9._-]+/i.test(value) ||
    /\bsk-[A-Za-z0-9._-]{6,}/i.test(value) ||
    /\bauthorization\s*[:=]/i.test(value) ||
    /\bapi[-_\s]?key\s*[:=]/i.test(value)
  );
}

function containsUnsafeExecutableText(value: string): boolean {
  return (
    /\bRAW[_ -]?PROVIDER[_ -]?RESPONSE\b/i.test(value) ||
    /\bchain[-_\s]?of[-_\s]?thought\b/i.test(value) ||
    /\breasoning\b/i.test(value) ||
    /\bBearer\s+[A-Za-z0-9._-]+/i.test(value) ||
    /\bsk-[A-Za-z0-9._-]{6,}/i.test(value) ||
    /\bauthorization\s*[:=]/i.test(value) ||
    /\bapi[-_\s]?key\s*[:=]/i.test(value)
  );
}

function sanitizeVisibleAgentText(params: {
  value: string;
  fallback: string;
  path: string;
  rawPrompt: string;
  maxChars: number;
}): { text: string; issues: AgentValidationIssue[] } {
  const cleaned = stripControlCharacters(params.value);
  if (containsUnsafeVisibleText(cleaned, params.rawPrompt)) {
    return {
      text: params.fallback,
      issues: [unsafeVisibleIssue(params.path)],
    };
  }
  return {
    text: sanitizeAgentSafeSummary(cleaned, params.maxChars),
    issues: [],
  };
}

function sanitizeTimeline(params: {
  timeline: readonly AgentTimelineEvent[];
  budget?: Partial<AgentSafeSummaryBudgetPolicy>;
  rawPrompt: string;
}): { timeline: AgentTimelineEvent[]; issues: AgentValidationIssue[] } {
  const out: AgentTimelineEvent[] = [];
  const issues: AgentValidationIssue[] = [];

  for (const event of params.timeline) {
    const sanitized = sanitizeAgentTimelineEvent(event, params.budget);
    const safeSummary = sanitizeVisibleAgentText({
      value: sanitized.safeSummary,
      fallback: "Agent timeline summary was hidden because it contained unsafe content.",
      path: `timeline.${event.id}.safeSummary`,
      rawPrompt: params.rawPrompt,
      maxChars: Number.MAX_SAFE_INTEGER,
    });
    issues.push(...safeSummary.issues);

    const next: AgentTimelineEvent = {
      ...sanitized,
      safeSummary: safeSummary.text,
    };

    if (sanitized.tool) {
      const toolName = sanitizeVisibleAgentText({
        value: sanitized.tool.toolName,
        fallback: "Agent tool",
        path: `timeline.${event.id}.tool.toolName`,
        rawPrompt: params.rawPrompt,
        maxChars: 80,
      });
      issues.push(...toolName.issues);
      const tool: AgentTimelineToolSummary = { toolName: toolName.text };
      if (sanitized.tool.inputSummary !== undefined) {
        const input = sanitizeVisibleAgentText({
          value: sanitized.tool.inputSummary,
          fallback: "Tool input summary was hidden because it contained unsafe content.",
          path: `timeline.${event.id}.tool.inputSummary`,
          rawPrompt: params.rawPrompt,
          maxChars: Number.MAX_SAFE_INTEGER,
        });
        issues.push(...input.issues);
        tool.inputSummary = input.text;
      }
      if (sanitized.tool.outputSummary !== undefined) {
        const output = sanitizeVisibleAgentText({
          value: sanitized.tool.outputSummary,
          fallback: "Tool output summary was hidden because it contained unsafe content.",
          path: `timeline.${event.id}.tool.outputSummary`,
          rawPrompt: params.rawPrompt,
          maxChars: Number.MAX_SAFE_INTEGER,
        });
        issues.push(...output.issues);
        tool.outputSummary = output.text;
      }
      tool.outputCount = sanitized.tool.outputCount;
      tool.validationIssueCount = sanitized.tool.validationIssueCount;
      tool.unresolvedCount = sanitized.tool.unresolvedCount;
      next.tool = tool;
    }

    out.push(next);
  }

  return { timeline: out, issues };
}

function sanitizeRuntimeErrors(params: {
  errors: readonly AgentRuntimeError[];
  rawPrompt: string;
}): { errors: AgentRuntimeError[]; issues: AgentValidationIssue[] } {
  const errors: AgentRuntimeError[] = [];
  const issues: AgentValidationIssue[] = [];
  for (const error of params.errors) {
    const safeSummary = sanitizeVisibleAgentText({
      value: error.safeSummary,
      fallback: "Agent runtime returned an error, but its summary was hidden for safety.",
      path: `errors.${error.code}.safeSummary`,
      rawPrompt: params.rawPrompt,
      maxChars: 240,
    });
    issues.push(...safeSummary.issues);
    errors.push({ ...error, safeSummary: safeSummary.text });
  }
  return { errors, issues };
}

function sanitizeUnresolvedItems(params: {
  unresolved: readonly AgentUnresolvedItem[];
  rawPrompt: string;
}): { unresolved: AgentUnresolvedItem[]; issues: AgentValidationIssue[] } {
  const unresolved: AgentUnresolvedItem[] = [];
  const issues: AgentValidationIssue[] = [];
  for (const item of params.unresolved) {
    const safeSummary = sanitizeVisibleAgentText({
      value: item.safeSummary,
      fallback: "Agent unresolved item was hidden because it contained unsafe content.",
      path: `unresolved.${item.code}.safeSummary`,
      rawPrompt: params.rawPrompt,
      maxChars: 240,
    });
    issues.push(...safeSummary.issues);
    unresolved.push({ ...item, safeSummary: safeSummary.text });
  }
  return { unresolved, issues };
}

function sanitizeValidationIssues(params: {
  issues: readonly AgentValidationIssue[];
  pathPrefix: string;
  rawPrompt: string;
}): { issues: AgentValidationIssue[]; sanitizationIssues: AgentValidationIssue[] } {
  const issues: AgentValidationIssue[] = [];
  const sanitizationIssues: AgentValidationIssue[] = [];
  for (const [index, issue] of params.issues.entries()) {
    const safeSummary = sanitizeVisibleAgentText({
      value: issue.safeSummary,
      fallback: "Agent review issue summary was hidden because it contained unsafe content.",
      path: `${params.pathPrefix}[${index}].safeSummary`,
      rawPrompt: params.rawPrompt,
      maxChars: 240,
    });
    sanitizationIssues.push(...safeSummary.issues);
    issues.push({ ...issue, safeSummary: safeSummary.text });
  }
  return { issues, sanitizationIssues };
}

function collectUnsafeProposalStepIssues(
  steps: readonly AgentProposal["steps"][number][],
): AgentValidationIssue[] {
  const issues: AgentValidationIssue[] = [];

  function check(value: string | undefined, path: string): void {
    if (value === undefined) return;
    const cleaned = stripControlCharacters(value);
    if (!containsUnsafeExecutableText(cleaned)) return;
    issues.push({
      code: "unsafe_raw_field",
      severity: "error",
      path,
      safeSummary: "Agent proposal contains unsafe executable text and cannot be applied.",
    });
  }

  for (const [index, step] of steps.entries()) {
    const path = `proposal.steps[${index}]`;
    switch (step.kind) {
      case "create_material_node":
        check(step.clientRef, `${path}.clientRef`);
        check(step.materialType, `${path}.materialType`);
        break;
      case "move_node":
        check(step.nodeId, `${path}.nodeId`);
        break;
      case "create_pipe":
        check(
          step.endpointNodeRefs?.from.kind === "created"
            ? step.endpointNodeRefs.from.clientRef
            : undefined,
          `${path}.endpointNodeRefs.from`,
        );
        check(
          step.endpointNodeRefs?.to.kind === "created"
            ? step.endpointNodeRefs.to.clientRef
            : undefined,
          `${path}.endpointNodeRefs.to`,
        );
        break;
      case "reconnect_pipe":
        check(step.pipeId, `${path}.pipeId`);
        check(
          step.endpointNodeRefs.from.kind === "created"
            ? step.endpointNodeRefs.from.clientRef
            : undefined,
          `${path}.endpointNodeRefs.from`,
        );
        check(
          step.endpointNodeRefs.to.kind === "created"
            ? step.endpointNodeRefs.to.clientRef
            : undefined,
          `${path}.endpointNodeRefs.to`,
        );
        break;
      case "set_node_text":
      case "set_node_name":
        check(
          step.nodeRef.kind === "created" ? step.nodeRef.clientRef : undefined,
          `${path}.nodeRef`,
        );
        check(step.to, `${path}.to`);
        break;
      case "set_device_info":
        check(
          step.nodeRef.kind === "created" ? step.nodeRef.clientRef : undefined,
          `${path}.nodeRef`,
        );
        check(step.to.deviceId, `${path}.to.deviceId`);
        check(step.to.deviceName, `${path}.to.deviceName`);
        break;
    }
  }

  return issues;
}

function sanitizeDomainDiffItem(params: {
  item: AgentDomainDiffItem;
  group: keyof AgentDomainDiff;
  rawPrompt: string;
}): { item: AgentDomainDiffItem; issues: AgentValidationIssue[] } {
  const issues: AgentValidationIssue[] = [];
  const safeSummary = sanitizeVisibleAgentText({
    value: params.item.safeSummary,
    fallback: "Agent domain diff summary was hidden because it contained unsafe content.",
    path: `domainDiff.${params.group}.${params.item.id}.safeSummary`,
    rawPrompt: params.rawPrompt,
    maxChars: 240,
  });
  issues.push(...safeSummary.issues);

  const next: AgentDomainDiffItem = { ...params.item, safeSummary: safeSummary.text };

  if (params.item.before !== undefined) {
    const before = sanitizeVisibleAgentText({
      value: params.item.before,
      fallback: "Previous value hidden for safety.",
      path: `domainDiff.${params.group}.${params.item.id}.before`,
      rawPrompt: params.rawPrompt,
      maxChars: 240,
    });
    issues.push(...before.issues);
    next.before = before.text;
  }

  if (params.item.after !== undefined) {
    const after = sanitizeVisibleAgentText({
      value: params.item.after,
      fallback: "Proposed value hidden for safety.",
      path: `domainDiff.${params.group}.${params.item.id}.after`,
      rawPrompt: params.rawPrompt,
      maxChars: 240,
    });
    issues.push(...after.issues);
    next.after = after.text;
  }

  return { item: next, issues };
}

function sanitizeDomainDiff(params: { diff: AgentDomainDiff; rawPrompt: string }): {
  diff: AgentDomainDiff;
  issues: AgentValidationIssue[];
} {
  const issues: AgentValidationIssue[] = [];

  function sanitizeGroup(group: keyof AgentDomainDiff): AgentDomainDiffItem[] {
    return params.diff[group].map((item) => {
      const sanitized = sanitizeDomainDiffItem({ item, group, rawPrompt: params.rawPrompt });
      issues.push(...sanitized.issues);
      return sanitized.item;
    });
  }

  return {
    diff: {
      createdNodes: sanitizeGroup("createdNodes"),
      movedNodes: sanitizeGroup("movedNodes"),
      createdPipes: sanitizeGroup("createdPipes"),
      reconnectedPipes: sanitizeGroup("reconnectedPipes"),
      textChanges: sanitizeGroup("textChanges"),
      nameChanges: sanitizeGroup("nameChanges"),
      deviceInfoChanges: sanitizeGroup("deviceInfoChanges"),
      unresolved: sanitizeGroup("unresolved"),
      risks: sanitizeGroup("risks"),
    },
    issues,
  };
}

function createProviderError(summary: string): AgentRuntimeError {
  return {
    code: "provider_error",
    safeSummary: summary,
  };
}

function normalizeThrownRuntimeFailure(
  error: unknown,
  rawPrompt: string,
): {
  status: Extract<AgentReviewStatus, "not_configured" | "provider_error">;
  errors: AgentRuntimeError[];
  issues: AgentValidationIssue[];
} {
  if (isRecord(error) && error.code === "agent_not_configured") {
    const fallback = "Agent runtime is not configured.";
    const safeSummary = sanitizeVisibleAgentText({
      value: typeof error.safeSummary === "string" ? error.safeSummary : fallback,
      fallback,
      path: "runtime.throw.safeSummary",
      rawPrompt,
      maxChars: 240,
    });
    return {
      status: "not_configured",
      errors: [{ code: "agent_not_configured", safeSummary: safeSummary.text }],
      issues: safeSummary.issues,
    };
  }

  return {
    status: "provider_error",
    errors: [
      createProviderError("Agent runtime request failed. Check runtime configuration and retry."),
    ],
    issues: [],
  };
}

function resolveAgentTarget(
  explicitTarget: AgentCanvasTarget | null | undefined,
  selectedNodeIds: readonly string[],
): AgentCanvasTarget | null {
  if (explicitTarget) {
    if (explicitTarget.kind === "selection" && explicitTarget.nodeIds.length === 0) return null;
    return explicitTarget;
  }
  if (selectedNodeIds.length === 0) return null;
  return { kind: "selection", nodeIds: [...selectedNodeIds] };
}

function getAgentTargetKey(target: AgentCanvasTarget | null): string {
  if (!target) return "null";
  if (target.kind === "selection") return `selection:${target.nodeIds.join("\u0000")}`;
  const rect = target.rect;
  return `rect:${rect.x}:${rect.y}:${rect.width}:${rect.height}`;
}

function getApplyDisabledReason(params: {
  editable: boolean;
  status: AgentReviewStatus;
  proposal: AgentProposal | null;
  hasUnsafeProposalSteps: boolean;
}): AgentReviewApplyDisabledReason {
  if (!params.editable) return "readonly";
  if (params.status === "running") return "running";
  if (params.status === "stale") return "stale";
  if (params.status === "applied" || params.status === "rejected") return "status";
  if (!params.proposal) return "malformed";
  if (params.proposal.steps.length === 0) return "empty";
  if (params.hasUnsafeProposalSteps) return "unsafe";
  if (!applyableReviewStatuses.has(params.status)) return "status";
  return null;
}

export function useAgentReview(options: UseAgentReviewOptions): AgentReviewController {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const [prompt, setPromptState] = useState("");
  const promptRef = useRef("");
  const runIdRef = useRef(0);

  const [status, setStatus] = useState<AgentReviewStatus>("idle");
  const [timeline, setTimeline] = useState<AgentTimelineEvent[]>([]);
  const [proposal, setProposal] = useState<AgentProposal | null>(null);
  const [runtimeErrors, setRuntimeErrors] = useState<AgentRuntimeError[]>([]);
  const [validationIssues, setValidationIssues] = useState<AgentValidationIssue[]>([]);
  const [warnings, setWarnings] = useState<AgentValidationIssue[]>([]);
  const [unresolved, setUnresolved] = useState<AgentUnresolvedItem[]>([]);
  const [skipped, setSkipped] = useState<AgentSkippedSummary[]>([]);
  const [applySummary, setApplySummary] = useState<AgentProposalApplySummary | null>(null);
  const [proposalTarget, setProposalTarget] = useState<AgentCanvasTarget | null>(null);
  const [hasUnsafeProposalSteps, setHasUnsafeProposalSteps] = useState(false);

  const liveTarget = useMemo<AgentCanvasTarget | null>(() => {
    return resolveAgentTarget(options.agentTarget, snapshot.selectedNodeIds);
  }, [options.agentTarget, snapshot.selectedNodeIds]);
  const liveTargetKey = useMemo(() => getAgentTargetKey(liveTarget), [liveTarget]);
  const target = proposalTarget ?? liveTarget;

  const editable = options.editable !== false;
  const runtime = options.runtime ?? null;
  const previousRuntimeRef = useRef(runtime);
  const latestRuntimeRef = useRef(runtime);
  const latestEditableRef = useRef(editable);
  const latestLiveTargetKeyRef = useRef("");
  latestRuntimeRef.current = runtime;
  latestEditableRef.current = editable;
  latestLiveTargetKeyRef.current = liveTargetKey;

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
    };
  }, []);

  const resetReviewState = useCallback(() => {
    setTimeline([]);
    setProposal(null);
    setRuntimeErrors([]);
    setValidationIssues([]);
    setWarnings([]);
    setUnresolved([]);
    setSkipped([]);
    setApplySummary(null);
    setProposalTarget(null);
    setHasUnsafeProposalSteps(false);
  }, []);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    setStatus("idle");
    resetReviewState();
  }, [resetReviewState]);

  useEffect(() => {
    if (previousRuntimeRef.current === runtime) return;
    previousRuntimeRef.current = runtime;
    runIdRef.current += 1;
    setStatus("idle");
    resetReviewState();
  }, [resetReviewState, runtime]);

  useEffect(() => {
    if (editable) return;
    runIdRef.current += 1;
    setStatus((current) => (current === "running" ? "idle" : current));
  }, [editable]);

  const setPrompt = useCallback((value: string) => {
    promptRef.current = value;
    setPromptState(value);
  }, []);

  const canRun =
    editable &&
    runtime !== null &&
    liveTarget !== null &&
    prompt.trim().length > 0 &&
    status !== "running";

  const applyDisabledReason = getApplyDisabledReason({
    editable,
    status,
    proposal,
    hasUnsafeProposalSteps,
  });
  const canApply = applyDisabledReason === null;

  const run = useCallback(async (): Promise<void> => {
    const nextRunId = runIdRef.current + 1;
    runIdRef.current = nextRunId;
    resetReviewState();

    if (!editable) {
      setStatus("idle");
      return;
    }

    const trimmedPrompt = promptRef.current.trim();
    if (trimmedPrompt.length === 0) {
      setStatus("idle");
      return;
    }

    const currentSnapshot = controller.getSnapshot();
    const activeTarget = resolveAgentTarget(options.agentTarget, currentSnapshot.selectedNodeIds);
    if (!activeTarget) {
      setStatus("idle");
      setWarnings([emptyTargetIssue()]);
      return;
    }

    const activeRuntime = options.runtime ?? null;
    if (!activeRuntime) {
      setStatus("not_configured");
      setRuntimeErrors([createProviderError("Agent runtime is not configured.")]);
      return;
    }

    setStatus("running");

    const document = controller.exportDocument();
    const materials = currentSnapshot.materials;
    const context = buildAgentCanvasContext({
      document,
      materials,
      target: activeTarget,
      redactionPolicy: options.contextRedactionPolicy,
      budgetPolicy: options.contextBudgetPolicy,
      extraContext: options.extraContext,
    });
    setWarnings([...context.warnings]);
    setSkipped([...context.skipped]);
    const activeTargetKey = getAgentTargetKey(activeTarget);

    try {
      const rawResponse: unknown = await activeRuntime.propose({
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
        userPrompt: trimmedPrompt,
        promptMetadata: {
          locale: options.locale,
          source: "react",
        },
        context,
      });
      if (runIdRef.current !== nextRunId) return;
      if (
        activeRuntime !== latestRuntimeRef.current ||
        !latestEditableRef.current ||
        activeTargetKey !== latestLiveTargetKeyRef.current
      ) {
        return;
      }

      const normalized = normalizeAgentRuntimeResponse(rawResponse);
      if (!normalized.ok) {
        setStatus("provider_error");
        setValidationIssues(normalized.issues);
        setRuntimeErrors([createProviderError("Agent runtime returned a malformed response.")]);
        return;
      }

      const compatibility = checkAgentRuntimeCompatibility({
        agentRuntimeProtocolVersion: normalized.response.agentRuntimeProtocolVersion,
        canvasIntentIrVersion: normalized.response.canvasIntentIrVersion,
      });
      if (!compatibility.compatible) {
        setStatus("agent_runtime_incompatible");
        const sanitizedCompatibilityIssues = sanitizeValidationIssues({
          issues: compatibility.issues,
          pathPrefix: "compatibility.issues",
          rawPrompt: trimmedPrompt,
        });
        setValidationIssues([
          ...sanitizedCompatibilityIssues.issues,
          ...sanitizedCompatibilityIssues.sanitizationIssues,
        ]);
        return;
      }

      const unsafePayloadIssues = collectUnsafeAgentRuntimePayloadIssues(rawResponse);
      const sanitizedTimeline = sanitizeTimeline({
        timeline: normalized.response.timeline,
        budget: options.safeSummaryBudgetPolicy,
        rawPrompt: trimmedPrompt,
      });
      const sanitizedErrors = sanitizeRuntimeErrors({
        errors: normalized.response.errors,
        rawPrompt: trimmedPrompt,
      });
      const sanitizedUnresolved = sanitizeUnresolvedItems({
        unresolved: normalized.response.unresolved,
        rawPrompt: trimmedPrompt,
      });

      const compiled = compileAgentProposal({
        document,
        materials,
        context,
        candidateIntents: normalized.response.candidateIntents,
        deviceInfoPolicy: options.deviceInfoPolicy,
      });
      const sanitizedDomainDiff = sanitizeDomainDiff({
        diff: compiled.domainDiff,
        rawPrompt: trimmedPrompt,
      });
      const sanitizedProposalUnresolved = sanitizeUnresolvedItems({
        unresolved: compiled.unresolved,
        rawPrompt: trimmedPrompt,
      });
      const sanitizedProposalWarnings = sanitizeValidationIssues({
        issues: compiled.warnings,
        pathPrefix: "proposal.warnings",
        rawPrompt: trimmedPrompt,
      });
      const sanitizedProposalValidationIssues = sanitizeValidationIssues({
        issues: compiled.validationIssues,
        pathPrefix: "proposal.validationIssues",
        rawPrompt: trimmedPrompt,
      });
      const unsafeProposalStepIssues = collectUnsafeProposalStepIssues(compiled.steps);
      const safeProposal: AgentProposal = {
        ...compiled,
        domainDiff: sanitizedDomainDiff.diff,
        unresolved: sanitizedProposalUnresolved.unresolved,
        warnings: sanitizedProposalWarnings.issues,
        validationIssues: sanitizedProposalValidationIssues.issues,
      };

      const nextUnresolved = [...sanitizedUnresolved.unresolved, ...safeProposal.unresolved];
      const nextWarnings = [...context.warnings, ...safeProposal.warnings];
      const nextValidationIssues = [
        ...unsafePayloadIssues,
        ...sanitizedTimeline.issues,
        ...sanitizedErrors.issues,
        ...sanitizedUnresolved.issues,
        ...sanitizedProposalUnresolved.issues,
        ...sanitizedDomainDiff.issues,
        ...sanitizedProposalWarnings.sanitizationIssues,
        ...sanitizedProposalValidationIssues.sanitizationIssues,
        ...unsafeProposalStepIssues,
        ...safeProposal.validationIssues,
      ];

      setTimeline(sanitizedTimeline.timeline);
      setRuntimeErrors(sanitizedErrors.errors);
      setProposal(safeProposal);
      setProposalTarget(activeTarget);
      setHasUnsafeProposalSteps(unsafeProposalStepIssues.length > 0);
      setUnresolved(nextUnresolved);
      setWarnings(nextWarnings);
      setValidationIssues(nextValidationIssues);

      const hasRuntimeErrors = sanitizedErrors.errors.length > 0;
      const hasReviewableContent =
        safeProposal.steps.length > 0 ||
        nextUnresolved.length > 0 ||
        nextWarnings.length > 0 ||
        nextValidationIssues.length > 0;
      const notConfigured = sanitizedErrors.errors.some(
        (error) => error.code === "agent_not_configured",
      );

      if (notConfigured) {
        setStatus("not_configured");
      } else if (hasRuntimeErrors && hasReviewableContent) {
        setStatus("partial_proposal");
      } else if (hasRuntimeErrors) {
        setStatus("provider_error");
      } else {
        setStatus("proposal_ready");
      }
    } catch (error) {
      if (runIdRef.current !== nextRunId) return;
      if (activeRuntime !== latestRuntimeRef.current || !latestEditableRef.current) return;
      const failure = normalizeThrownRuntimeFailure(error, trimmedPrompt);
      setStatus(failure.status);
      setRuntimeErrors(failure.errors);
      setValidationIssues(failure.issues);
    }
  }, [
    controller,
    editable,
    options.agentTarget,
    options.contextBudgetPolicy,
    options.contextRedactionPolicy,
    options.deviceInfoPolicy,
    options.extraContext,
    options.locale,
    options.runtime,
    options.safeSummaryBudgetPolicy,
    resetReviewState,
  ]);

  const confirm = useCallback((): ApplyAgentProposalResult | null => {
    if (!proposal || !canApply) return null;

    const currentSnapshot = controller.getSnapshot();
    const result = applyAgentProposalToDocument({
      proposal,
      document: controller.exportDocument(),
      materials: currentSnapshot.materials,
    });

    if (result.ok) {
      controller.applyDocument(result.nextDocument, {
        source: "host",
        historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
      });
      setStatus("applied");
      setApplySummary(result.summary);
      return result;
    }

    const sanitizedApplyIssues = sanitizeValidationIssues({
      issues: result.issues,
      pathPrefix: "apply.issues",
      rawPrompt: promptRef.current,
    });
    setValidationIssues([
      ...sanitizedApplyIssues.issues,
      ...sanitizedApplyIssues.sanitizationIssues,
    ]);
    setStatus(result.reason === "stale" ? "stale" : "apply_failed");
    return result;
  }, [canApply, controller, proposal]);

  const reject = useCallback(() => {
    if (!proposal) return;
    setStatus("rejected");
  }, [proposal]);

  return {
    prompt,
    status,
    target,
    timeline,
    proposal,
    runtimeErrors,
    validationIssues,
    warnings,
    unresolved,
    skipped,
    applySummary,
    canRun,
    canApply,
    applyDisabledReason,
    setPrompt,
    reset,
    run,
    confirm,
    reject,
  };
}
