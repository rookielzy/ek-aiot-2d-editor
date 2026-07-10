export type SafeDiagnosticEventName = "agent_request" | "agent_response";

export type SafeDiagnosticStage =
  | "guard_rejected"
  | "authorized"
  | "redacted"
  | "provider_completed"
  | "provider_failed";

export type SafeAuthorizationOutcome = "authorized" | "rejected" | "dev_bypass" | "not_configured";

export type SafeTrustOutcome = "trusted" | "rejected" | "not_configured";

export type SafeRateLimitOutcome = "allowed" | "rejected" | "not_configured";

export interface SafeDiagnosticCounts {
  candidateIntents?: number;
  unresolved?: number;
  errors?: number;
}

export interface SafeDiagnosticPolicy {
  authorization: SafeAuthorizationOutcome;
  host: SafeTrustOutcome;
  origin: SafeTrustOutcome;
  rateLimit: SafeRateLimitOutcome;
}

/**
 * This is intentionally a closed schema. It contains summary metadata only, never request or
 * provider payloads.
 */
export interface SafeDiagnosticEvent {
  event: SafeDiagnosticEventName;
  stage: SafeDiagnosticStage;
  code?: string;
  correlationId?: string;
  counts?: SafeDiagnosticCounts;
  policy: SafeDiagnosticPolicy;
}

export type SafeDiagnosticSink = (event: SafeDiagnosticEvent) => void;

export interface SafeLogger {
  log(event: SafeDiagnosticEvent): void;
}

const eventNames = new Set<SafeDiagnosticEventName>(["agent_request", "agent_response"]);
const stages = new Set<SafeDiagnosticStage>([
  "guard_rejected",
  "authorized",
  "redacted",
  "provider_completed",
  "provider_failed",
]);
const authorizationOutcomes = new Set<SafeAuthorizationOutcome>([
  "authorized",
  "rejected",
  "dev_bypass",
  "not_configured",
]);
const trustOutcomes = new Set<SafeTrustOutcome>(["trusted", "rejected", "not_configured"]);
const rateLimitOutcomes = new Set<SafeRateLimitOutcome>(["allowed", "rejected", "not_configured"]);
const safeDiagnosticCodes = new Set([
  "agent_method_not_allowed",
  "agent_content_type_invalid",
  "agent_body_too_large",
  "agent_request_invalid",
  "agent_request_untrusted_host",
  "agent_request_untrusted_origin",
  "agent_rate_limited",
  "agent_unauthorized",
  "agent_runtime_incompatible",
  "agent_prompt_redaction_failed",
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
const safeCorrelationIdPattern = /^[A-Za-z0-9_-]{1,128}$/;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeCount(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000
  );
}

function projectCounts(value: unknown): SafeDiagnosticCounts | undefined {
  if (!isRecord(value)) return undefined;
  const counts: SafeDiagnosticCounts = {};
  if (isSafeCount(value.candidateIntents)) counts.candidateIntents = value.candidateIntents;
  if (isSafeCount(value.unresolved)) counts.unresolved = value.unresolved;
  if (isSafeCount(value.errors)) counts.errors = value.errors;
  return Object.keys(counts).length > 0 ? counts : undefined;
}

function projectPolicy(value: unknown): SafeDiagnosticPolicy | undefined {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.authorization !== "string" ||
    !authorizationOutcomes.has(value.authorization as SafeAuthorizationOutcome) ||
    typeof value.host !== "string" ||
    !trustOutcomes.has(value.host as SafeTrustOutcome) ||
    typeof value.origin !== "string" ||
    !trustOutcomes.has(value.origin as SafeTrustOutcome) ||
    typeof value.rateLimit !== "string" ||
    !rateLimitOutcomes.has(value.rateLimit as SafeRateLimitOutcome)
  ) {
    return undefined;
  }

  return {
    authorization: value.authorization as SafeAuthorizationOutcome,
    host: value.host as SafeTrustOutcome,
    origin: value.origin as SafeTrustOutcome,
    rateLimit: value.rateLimit as SafeRateLimitOutcome,
  };
}

function projectEvent(value: unknown): SafeDiagnosticEvent | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.event !== "string" || !eventNames.has(value.event as SafeDiagnosticEventName)) {
    return undefined;
  }
  if (typeof value.stage !== "string" || !stages.has(value.stage as SafeDiagnosticStage)) {
    return undefined;
  }

  const policy = projectPolicy(value.policy);
  if (policy === undefined) return undefined;

  const code =
    typeof value.code === "string" && safeDiagnosticCodes.has(value.code) ? value.code : undefined;
  const correlationId =
    typeof value.correlationId === "string" && safeCorrelationIdPattern.test(value.correlationId)
      ? value.correlationId
      : undefined;
  const counts = projectCounts(value.counts);

  return {
    event: value.event as SafeDiagnosticEventName,
    stage: value.stage as SafeDiagnosticStage,
    ...(code === undefined ? {} : { code }),
    ...(correlationId === undefined ? {} : { correlationId }),
    ...(counts === undefined ? {} : { counts }),
    policy,
  };
}

export function createSafeLogger(sink?: SafeDiagnosticSink): SafeLogger {
  return {
    log(event): void {
      if (sink === undefined) return;
      const safeEvent = projectEvent(event);
      if (safeEvent === undefined) return;
      try {
        sink(safeEvent);
      } catch {
        // Diagnostics must never affect the request path.
      }
    },
  };
}
