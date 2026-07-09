import {
  computed,
  ref,
  shallowRef,
  toValue,
  type ComputedRef,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";

import {
  agentRuntimeProtocolVersion,
  buildAgentCanvasContext,
  canvasIntentIrVersion,
  checkAgentRuntimeCompatibility,
  collectUnsafeAgentRuntimePayloadIssues,
  compileAgentProposal,
  sanitizeAgentTimelineEvent,
  sanitizeAgentSafeSummary,
} from "@ek-aiot/2d-editor-core";
import type {
  AgentCanvasTarget,
  AgentContextBudgetPolicy,
  AgentContextRedactionPolicy,
  AgentDeviceInfoValidationPolicy,
  AgentProposal,
  AgentProposalApplySummary,
  AgentRuntimeClient,
  AgentRuntimeError,
  AgentRuntimeProposeResponse,
  AgentSafeSummaryBudgetPolicy,
  AgentSkippedSummary,
  AgentTimelineEvent,
  AgentTimelinePhase,
  AgentTimelineStatus,
  AgentTimelineToolSummary,
  AgentUnresolvedItem,
  AgentValidationIssue,
  ApplyAgentProposalResult,
} from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../../stores/editor.store";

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

export interface UseAgentReviewOptions {
  store: EditorStore;
  runtime: MaybeRefOrGetter<AgentRuntimeClient | null | undefined>;
  locale?: MaybeRefOrGetter<string | undefined>;
  editable?: MaybeRefOrGetter<boolean | undefined>;
  agentTarget?: MaybeRefOrGetter<AgentCanvasTarget | null | undefined>;
  contextRedactionPolicy?: MaybeRefOrGetter<AgentContextRedactionPolicy | undefined>;
  contextBudgetPolicy?: MaybeRefOrGetter<Partial<AgentContextBudgetPolicy> | undefined>;
  safeSummaryBudgetPolicy?: MaybeRefOrGetter<Partial<AgentSafeSummaryBudgetPolicy> | undefined>;
  deviceInfoPolicy?: MaybeRefOrGetter<Partial<AgentDeviceInfoValidationPolicy> | undefined>;
  extraContext?: MaybeRefOrGetter<readonly unknown[] | undefined>;
}

type UnknownRecord = Record<string, unknown>;

type NormalizedRuntimeResponse =
  | { ok: true; response: AgentRuntimeProposeResponse }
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

function hasOwn(record: UnknownRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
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

function readOption<T>(value: MaybeRefOrGetter<T> | undefined): T | undefined {
  return value === undefined ? undefined : toValue(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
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
    retryable: value.retryable,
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
    targetId: value.targetId,
    targetKind: value.targetKind as AgentUnresolvedItem["targetKind"] | undefined,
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
    if (!hasOwn(value, field)) return { ok: false, issues: [malformedIssue(field, "present")] };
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
  if (!Array.isArray(value.errors))
    return { ok: false, issues: [malformedIssue("errors", "array")] };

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
      agentRuntimeProtocolVersion:
        value.agentRuntimeProtocolVersion as AgentRuntimeProposeResponse["agentRuntimeProtocolVersion"],
      canvasIntentIrVersion:
        value.canvasIntentIrVersion as AgentRuntimeProposeResponse["canvasIntentIrVersion"],
      timeline,
      candidateIntents: value.candidateIntents as AgentRuntimeProposeResponse["candidateIntents"],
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
      const tool: AgentTimelineToolSummary = { toolName: sanitized.tool.toolName };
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

export function useAgentReview(params: UseAgentReviewOptions): {
  prompt: Ref<string>;
  status: Ref<AgentReviewStatus>;
  target: ComputedRef<AgentCanvasTarget | null>;
  timeline: Ref<AgentTimelineEvent[]>;
  proposal: Ref<AgentProposal | null>;
  runtimeErrors: Ref<AgentRuntimeError[]>;
  validationIssues: Ref<AgentValidationIssue[]>;
  warnings: Ref<AgentValidationIssue[]>;
  unresolved: Ref<AgentUnresolvedItem[]>;
  skipped: Ref<AgentSkippedSummary[]>;
  applySummary: Ref<AgentProposalApplySummary | null>;
  canRun: ComputedRef<boolean>;
  canApply: ComputedRef<boolean>;
  setPrompt: (value: string) => void;
  reset: () => void;
  run: () => Promise<void>;
  confirm: () => ApplyAgentProposalResult | null;
  reject: () => void;
} {
  const prompt = ref("");
  const status = ref<AgentReviewStatus>("idle");
  const timeline = ref<AgentTimelineEvent[]>([]);
  const proposal = shallowRef<AgentProposal | null>(null);
  const runtimeErrors = ref<AgentRuntimeError[]>([]);
  const validationIssues = ref<AgentValidationIssue[]>([]);
  const warnings = ref<AgentValidationIssue[]>([]);
  const unresolved = ref<AgentUnresolvedItem[]>([]);
  const skipped = ref<AgentSkippedSummary[]>([]);
  const applySummary = ref<AgentProposalApplySummary | null>(null);
  let runId = 0;

  const target = computed<AgentCanvasTarget | null>(() => {
    const explicit = readOption(params.agentTarget);
    if (explicit) return explicit;
    const selectedNodeIds = [...params.store.selectedNodeIds];
    if (selectedNodeIds.length === 0) return null;
    return { kind: "selection", nodeIds: selectedNodeIds };
  });

  const editable = computed(() => readOption(params.editable) !== false);
  const runtime = computed(() => readOption(params.runtime) ?? null);

  const canRun = computed(
    () =>
      editable.value &&
      runtime.value !== null &&
      target.value !== null &&
      prompt.value.trim().length > 0 &&
      status.value !== "running",
  );

  const canApply = computed(
    () =>
      editable.value &&
      applyableReviewStatuses.has(status.value) &&
      proposal.value !== null &&
      proposal.value.steps.length > 0,
  );

  function resetReviewState(): void {
    timeline.value = [];
    proposal.value = null;
    runtimeErrors.value = [];
    validationIssues.value = [];
    warnings.value = [];
    unresolved.value = [];
    skipped.value = [];
    applySummary.value = null;
  }

  function reset(): void {
    runId += 1;
    status.value = "idle";
    resetReviewState();
  }

  function setPrompt(value: string): void {
    prompt.value = value;
  }

  async function run(): Promise<void> {
    const nextRunId = runId + 1;
    runId = nextRunId;
    resetReviewState();

    const trimmedPrompt = prompt.value.trim();
    if (trimmedPrompt.length === 0) {
      status.value = "idle";
      return;
    }

    const activeTarget = target.value;
    if (!activeTarget) {
      status.value = "idle";
      warnings.value = [emptyTargetIssue()];
      return;
    }

    const activeRuntime = runtime.value;
    if (!activeRuntime) {
      status.value = "not_configured";
      runtimeErrors.value = [createProviderError("Agent runtime is not configured.")];
      return;
    }

    status.value = "running";

    const document = params.store.exportDocument();
    const context = buildAgentCanvasContext({
      document,
      materials: params.store.materials,
      target: activeTarget,
      redactionPolicy: readOption(params.contextRedactionPolicy),
      budgetPolicy: readOption(params.contextBudgetPolicy),
      extraContext: readOption(params.extraContext),
    });
    warnings.value = [...context.warnings];
    skipped.value = [...context.skipped];

    try {
      const rawResponse: unknown = await activeRuntime.propose({
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
        userPrompt: trimmedPrompt,
        promptMetadata: {
          locale: readOption(params.locale),
          source: "vue",
        },
        context,
      });
      if (runId !== nextRunId) return;

      const normalized = normalizeAgentRuntimeResponse(rawResponse);
      if (!normalized.ok) {
        status.value = "provider_error";
        validationIssues.value = normalized.issues;
        runtimeErrors.value = [createProviderError("Agent runtime returned a malformed response.")];
        return;
      }

      const compatibility = checkAgentRuntimeCompatibility({
        agentRuntimeProtocolVersion: normalized.response.agentRuntimeProtocolVersion,
        canvasIntentIrVersion: normalized.response.canvasIntentIrVersion,
      });
      if (!compatibility.compatible) {
        status.value = "agent_runtime_incompatible";
        validationIssues.value = compatibility.issues;
        return;
      }

      const unsafePayloadIssues = collectUnsafeAgentRuntimePayloadIssues(rawResponse);
      const safeSummaryBudget = readOption(params.safeSummaryBudgetPolicy);
      const sanitizedTimeline = sanitizeTimeline({
        timeline: normalized.response.timeline,
        budget: safeSummaryBudget,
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
        materials: params.store.materials,
        context,
        candidateIntents: normalized.response.candidateIntents,
        deviceInfoPolicy: readOption(params.deviceInfoPolicy),
      });

      timeline.value = sanitizedTimeline.timeline;
      runtimeErrors.value = sanitizedErrors.errors;
      proposal.value = compiled;
      unresolved.value = [...sanitizedUnresolved.unresolved, ...compiled.unresolved];
      warnings.value = [...warnings.value, ...compiled.warnings];
      validationIssues.value = [
        ...unsafePayloadIssues,
        ...sanitizedTimeline.issues,
        ...sanitizedErrors.issues,
        ...sanitizedUnresolved.issues,
        ...compiled.validationIssues,
      ];

      const hasRuntimeErrors = runtimeErrors.value.length > 0;
      const hasReviewableContent =
        compiled.steps.length > 0 ||
        unresolved.value.length > 0 ||
        warnings.value.length > 0 ||
        validationIssues.value.length > 0;
      const notConfigured = runtimeErrors.value.some(
        (error) => error.code === "agent_not_configured",
      );

      if (notConfigured) {
        status.value = "not_configured";
      } else if (hasRuntimeErrors && hasReviewableContent) {
        status.value = "partial_proposal";
      } else if (hasRuntimeErrors) {
        status.value = "provider_error";
      } else {
        status.value = "proposal_ready";
      }
    } catch (error) {
      if (runId !== nextRunId) return;
      const failure = normalizeThrownRuntimeFailure(error, trimmedPrompt);
      status.value = failure.status;
      runtimeErrors.value = failure.errors;
      validationIssues.value = failure.issues;
    }
  }

  function confirm(): ApplyAgentProposalResult | null {
    if (!proposal.value || !canApply.value) return null;
    const result = params.store.applyAgentProposal({
      proposal: proposal.value,
      materials: params.store.materials,
    });

    if (result.ok) {
      status.value = "applied";
      applySummary.value = result.summary;
      return result;
    }

    validationIssues.value = result.issues;
    status.value = result.reason === "stale" ? "stale" : "apply_failed";
    return result;
  }

  function reject(): void {
    if (!proposal.value) return;
    status.value = "rejected";
  }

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
    setPrompt,
    reset,
    run,
    confirm,
    reject,
  };
}

export type AgentReviewController = ReturnType<typeof useAgentReview>;
