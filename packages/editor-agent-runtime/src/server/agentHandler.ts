import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  collectUnsafeAgentRuntimePayloadIssues,
  validateCanvasIntentCandidate,
  type AgentRuntimeError,
  type AgentRuntimeProposeResponse,
  type AgentTimelineEvent,
  type AgentUnresolvedItem,
  type CanvasIntent,
} from "@ek-aiot/2d-editor-core";

import type { AgentProviderAdapter, AgentProviderResult } from "../provider/types";
import {
  authorizeAgentRequest,
  canUseRawPromptForDemo,
  checkAgentRequestGuards,
  createInMemoryRateLimiter,
  readAgentRequestJsonBody,
  resolveAgentRequestPolicy,
  validateAgentProposeRequest,
  type AgentHandlerRequestContext,
  type AgentRequestPolicy,
  type AgentRequestPolicyOutcome,
} from "./requestGuards";
import { resolvePromptRedactor, type PromptRedactor } from "./promptRedaction";
import { createSafeLogger, type SafeDiagnosticEvent, type SafeDiagnosticSink } from "./safeLogger";

export interface CreateAgentHandlerOptions {
  provider: AgentProviderAdapter;
  requestPolicy?: AgentRequestPolicy;
  promptRedactor?: PromptRedactor;
  logger?: SafeDiagnosticSink;
  diagnostics?: SafeDiagnosticSink;
  createCorrelationId?: () => string;
}

export type AgentHandler = (
  request: Request,
  context?: AgentHandlerRequestContext,
) => Promise<Response>;

type UnknownRecord = Record<string, unknown>;

const knownProviderErrorCodes = new Set([
  "agent_not_configured",
  "provider_aborted",
  "provider_configuration_invalid",
  "provider_invalid_response",
  "provider_invalid_tool_call",
  "provider_missing_tool_call",
  "provider_request_failed",
  "provider_response_too_large",
  "provider_timeout",
  "provider_truncated_response",
  "provider_unavailable",
]);

const timelinePhases = new Set<AgentTimelineEvent["phase"]>([
  "read_context",
  "match_materials",
  "generate_layout",
  "validate_scope",
  "build_proposal",
  "provider_call",
]);

const timelineStatuses = new Set<AgentTimelineEvent["status"]>([
  "pending",
  "running",
  "completed",
  "warning",
  "error",
]);

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeSummaryForFailure(code: string): string {
  switch (code) {
    case "agent_method_not_allowed":
      return "Agent runtime requests must use POST.";
    case "agent_content_type_invalid":
      return "Agent runtime requests must use a JSON content type.";
    case "agent_body_too_large":
      return "Agent runtime request body exceeded the allowed size.";
    case "agent_runtime_incompatible":
      return "Agent runtime protocol is incompatible with this server.";
    case "agent_request_untrusted_host":
    case "agent_request_untrusted_origin":
      return "Agent runtime request was rejected by the host trust policy.";
    case "agent_rate_limited":
      return "Agent runtime request rate is temporarily limited.";
    case "agent_unauthorized":
      return "Agent runtime request is not authorized.";
    case "agent_prompt_redaction_failed":
      return "Agent runtime could not prepare a safe prompt.";
    case "agent_not_configured":
      return "The agent provider is not configured.";
    case "provider_configuration_invalid":
      return "The agent provider configuration is invalid.";
    case "provider_timeout":
      return "The agent provider request timed out.";
    case "provider_request_failed":
      return "The agent provider request failed.";
    case "provider_invalid_response":
      return "The agent provider returned an invalid proposal response.";
    default:
      return "The agent provider could not complete the proposal request.";
  }
}

function createFailureResponse(params: {
  code: string;
  retryable?: boolean;
}): AgentRuntimeProposeResponse {
  const error: AgentRuntimeError = {
    code: params.code,
    safeSummary: safeSummaryForFailure(params.code),
    ...(params.retryable === undefined ? {} : { retryable: params.retryable }),
  };
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [error],
  };
}

function jsonResponse(response: AgentRuntimeProposeResponse): Response {
  return new Response(JSON.stringify(response), {
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
    },
  });
}

function safeTimelineSummary(
  phase: AgentTimelineEvent["phase"],
  status: AgentTimelineEvent["status"],
): string {
  if (status === "error") return "An agent proposal stage did not complete.";
  if (phase === "provider_call") return "The provider proposal stage completed.";
  if (phase === "build_proposal") return "The proposal was normalized.";
  return "An agent proposal stage completed.";
}

function sanitizeTimeline(value: unknown): AgentTimelineEvent[] {
  if (!Array.isArray(value)) return [];
  const timeline: AgentTimelineEvent[] = [];
  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) continue;
    if (
      typeof item.phase !== "string" ||
      !timelinePhases.has(item.phase as AgentTimelineEvent["phase"])
    ) {
      continue;
    }
    if (
      typeof item.status !== "string" ||
      !timelineStatuses.has(item.status as AgentTimelineEvent["status"])
    ) {
      continue;
    }
    const id =
      typeof item.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(item.id)
        ? item.id
        : `provider-stage-${index + 1}`;
    const phase = item.phase as AgentTimelineEvent["phase"];
    const status = item.status as AgentTimelineEvent["status"];
    timeline.push({
      id,
      phase,
      status,
      safeSummary: safeTimelineSummary(phase, status),
    });
  }
  return timeline;
}

function containsRawPrompt(value: unknown, rawPrompt: string): boolean {
  if (typeof value === "string") return rawPrompt.length > 0 && value.includes(rawPrompt);
  if (Array.isArray(value)) return value.some((item) => containsRawPrompt(item, rawPrompt));
  if (isRecord(value))
    return Object.values(value).some((item) => containsRawPrompt(item, rawPrompt));
  return false;
}

function sanitizeCandidates(params: { value: unknown; rawPrompt: string }): {
  candidateIntents: CanvasIntent[];
  unresolved: AgentUnresolvedItem[];
} {
  if (!Array.isArray(params.value)) return { candidateIntents: [], unresolved: [] };
  const candidateIntents: CanvasIntent[] = [];
  const unresolved: AgentUnresolvedItem[] = [];
  for (const candidate of params.value) {
    if (collectUnsafeAgentRuntimePayloadIssues(candidate).length > 0) {
      unresolved.push({
        code: "provider_invalid_candidate",
        safeSummary: "A provider proposal was ignored because it was invalid.",
      });
      continue;
    }
    const validated = validateCanvasIntentCandidate(candidate);
    if (
      !validated.ok ||
      validated.value.kind === "unresolved_request" ||
      containsRawPrompt(validated.value, params.rawPrompt)
    ) {
      unresolved.push({
        code: "provider_invalid_candidate",
        safeSummary: "A provider proposal was ignored because it was invalid.",
      });
      continue;
    }
    candidateIntents.push(validated.value);
  }
  return { candidateIntents, unresolved };
}

function sanitizeUnresolved(value: unknown): AgentUnresolvedItem[] {
  if (!Array.isArray(value)) return [];
  return value.map(() => ({
    code: "provider_unresolved",
    safeSummary: "The provider could not resolve part of the request.",
  }));
}

function sanitizeErrors(value: unknown): AgentRuntimeError[] {
  if (!Array.isArray(value)) return [];
  const errors: AgentRuntimeError[] = [];
  for (const error of value) {
    const code =
      isRecord(error) && typeof error.code === "string" && knownProviderErrorCodes.has(error.code)
        ? error.code
        : "provider_unavailable";
    const retryable =
      isRecord(error) && typeof error.retryable === "boolean" ? error.retryable : undefined;
    errors.push({
      code,
      safeSummary: safeSummaryForFailure(code),
      ...(retryable === undefined ? {} : { retryable }),
    });
  }
  return errors;
}

function sanitizeProviderResult(params: {
  value: unknown;
  rawPrompt: string;
}): AgentRuntimeProposeResponse | undefined {
  if (!isRecord(params.value)) return undefined;
  if (
    !Array.isArray(params.value.timeline) ||
    !Array.isArray(params.value.candidateIntents) ||
    !Array.isArray(params.value.unresolved) ||
    !Array.isArray(params.value.errors)
  ) {
    return undefined;
  }
  if (collectUnsafeAgentRuntimePayloadIssues(params.value).length > 0) return undefined;

  const candidates = sanitizeCandidates({
    value: params.value.candidateIntents,
    rawPrompt: params.rawPrompt,
  });
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: sanitizeTimeline(params.value.timeline),
    candidateIntents: candidates.candidateIntents,
    unresolved: [...candidates.unresolved, ...sanitizeUnresolved(params.value.unresolved)],
    errors: sanitizeErrors(params.value.errors),
  };
}

function createCorrelationId(createId: (() => string) | undefined): string {
  try {
    const provided = createId?.();
    if (typeof provided === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(provided)) {
      return provided;
    }
  } catch {
    // A correlation id is only a diagnostic convenience.
  }
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function withAuthorizationOutcome(params: {
  policy: AgentRequestPolicyOutcome;
  authorization: AgentRequestPolicyOutcome["authorization"];
}): AgentRequestPolicyOutcome {
  return { ...params.policy, authorization: params.authorization };
}

function event(params: {
  event: SafeDiagnosticEvent["event"];
  stage: SafeDiagnosticEvent["stage"];
  correlationId: string;
  policy: AgentRequestPolicyOutcome;
  code?: string;
  counts?: SafeDiagnosticEvent["counts"];
}): SafeDiagnosticEvent {
  return {
    event: params.event,
    stage: params.stage,
    correlationId: params.correlationId,
    policy: params.policy,
    ...(params.code === undefined ? {} : { code: params.code }),
    ...(params.counts === undefined ? {} : { counts: params.counts }),
  };
}

export function createAgentHandler(options: CreateAgentHandlerOptions): AgentHandler {
  const policy = resolveAgentRequestPolicy(options.requestPolicy);
  const rateLimiter =
    policy.rateLimit === undefined ? undefined : createInMemoryRateLimiter(policy.rateLimit);
  const promptRedactor = resolvePromptRedactor(options.promptRedactor);
  const logger = createSafeLogger(options.logger);
  const diagnostics = createSafeLogger(options.diagnostics);

  function emit(value: SafeDiagnosticEvent): void {
    logger.log(value);
    diagnostics.log(value);
  }

  return async (request, requestContext = {}): Promise<Response> => {
    const correlationId = createCorrelationId(options.createCorrelationId);
    const guard = checkAgentRequestGuards({
      request,
      context: requestContext,
      policy,
      rateLimiter,
    });
    if (!guard.ok) {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: guard.policy,
          code: guard.code,
        }),
      );
      return jsonResponse(createFailureResponse({ code: guard.code }));
    }

    const authorization = await authorizeAgentRequest({
      request,
      context: requestContext,
      policy,
    });
    const authorizedPolicy = withAuthorizationOutcome({
      policy: guard.policy,
      authorization: authorization.authorization,
    });
    if (!authorization.ok) {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: authorizedPolicy,
          code: authorization.code,
        }),
      );
      return jsonResponse(createFailureResponse({ code: authorization.code }));
    }
    emit(
      event({
        event: "agent_request",
        stage: "authorized",
        correlationId,
        policy: authorizedPolicy,
      }),
    );

    const body = await readAgentRequestJsonBody({
      request,
      bodyLimitBytes: policy.bodyLimitBytes,
    });
    if (!body.ok) {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: authorizedPolicy,
          code: body.code,
        }),
      );
      return jsonResponse(createFailureResponse({ code: body.code }));
    }

    const validated = validateAgentProposeRequest({
      value: body.value,
      promptMaxChars: policy.promptMaxChars,
    });
    if (!validated.ok) {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: authorizedPolicy,
          code: validated.code,
        }),
      );
      return jsonResponse(createFailureResponse({ code: validated.code }));
    }

    let redactedPrompt: unknown;
    try {
      redactedPrompt = canUseRawPromptForDemo({ request, policy })
        ? validated.request.userPrompt
        : promptRedactor(validated.request.userPrompt);
    } catch {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: authorizedPolicy,
          code: "agent_prompt_redaction_failed",
        }),
      );
      return jsonResponse(createFailureResponse({ code: "agent_prompt_redaction_failed" }));
    }
    if (typeof redactedPrompt !== "string") {
      emit(
        event({
          event: "agent_request",
          stage: "guard_rejected",
          correlationId,
          policy: authorizedPolicy,
          code: "agent_prompt_redaction_failed",
        }),
      );
      return jsonResponse(createFailureResponse({ code: "agent_prompt_redaction_failed" }));
    }
    emit(
      event({
        event: "agent_request",
        stage: "redacted",
        correlationId,
        policy: authorizedPolicy,
      }),
    );

    let providerResult: AgentProviderResult;
    try {
      providerResult = await options.provider.propose({
        redactedPrompt,
        safeContext: validated.request.context,
        locale: validated.request.promptMetadata?.locale,
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
      });
    } catch {
      emit(
        event({
          event: "agent_response",
          stage: "provider_failed",
          correlationId,
          policy: authorizedPolicy,
          code: "provider_unavailable",
        }),
      );
      return jsonResponse(createFailureResponse({ code: "provider_unavailable", retryable: true }));
    }

    const response = sanitizeProviderResult({
      value: providerResult,
      rawPrompt: validated.request.userPrompt,
    });
    if (response === undefined) {
      emit(
        event({
          event: "agent_response",
          stage: "provider_failed",
          correlationId,
          policy: authorizedPolicy,
          code: "provider_invalid_response",
        }),
      );
      return jsonResponse(
        createFailureResponse({ code: "provider_invalid_response", retryable: true }),
      );
    }

    emit(
      event({
        event: "agent_response",
        stage: "provider_completed",
        correlationId,
        policy: authorizedPolicy,
        counts: {
          candidateIntents: response.candidateIntents.length,
          unresolved: response.unresolved.length,
          errors: response.errors.length,
        },
      }),
    );
    return jsonResponse(response);
  };
}
