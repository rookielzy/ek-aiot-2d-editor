import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  checkAgentRuntimeCompatibility,
  type AgentCanvasContext,
  type AgentRuntimeProposeRequest,
} from "@ek-aiot/2d-editor-core";

import { declaredContentLengthExceeds, hasJsonContentType } from "../transport/http";

export const defaultAgentRequestBodyLimitBytes = 128 * 1024;
export const defaultAgentPromptMaxChars = 4_000;

export interface AgentHandlerRequestContext {
  /** A trusted adapter may pass the direct peer address. Forwarded headers are never read here. */
  remoteAddress?: string;
  /** A trusted adapter may cancel work after its client disconnects. */
  signal?: AbortSignal;
}

export interface AgentRateLimitKeyParams {
  request: Request;
  context: AgentHandlerRequestContext;
}

export interface AgentRateLimitOptions {
  maxRequests: number;
  windowMs: number;
  maxEntries?: number;
  getKey?: (params: AgentRateLimitKeyParams) => string | undefined;
}

export interface AgentRequestPolicy {
  environment?: "production" | "development";
  trustedHosts?: readonly string[];
  trustedOrigins?: readonly string[];
  bodyLimitBytes?: number;
  promptMaxChars?: number;
  rateLimit?: AgentRateLimitOptions;
  authorizeRequest?: (
    request: Request,
    context: AgentHandlerRequestContext,
  ) => boolean | Promise<boolean>;
  localDemo?: {
    enabled: true;
    allowUnauthenticatedDev?: boolean;
    allowRawPromptForDemo?: boolean;
  };
}

export interface ResolvedAgentRequestPolicy {
  environment: "production" | "development";
  trustedHosts?: readonly string[];
  trustedOrigins?: readonly string[];
  bodyLimitBytes: number;
  promptMaxChars: number;
  rateLimit?: AgentRateLimitOptions;
  authorizeRequest?: AgentRequestPolicy["authorizeRequest"];
  localDemo?: AgentRequestPolicy["localDemo"];
}

export interface AgentRateLimiter {
  consume(key: string): boolean;
}

export type AgentTrustOutcome = "trusted" | "rejected" | "not_configured";
export type AgentRateLimitOutcome = "allowed" | "rejected" | "not_configured";
export type AgentAuthorizationOutcome = "authorized" | "rejected" | "dev_bypass" | "not_configured";

export interface AgentRequestPolicyOutcome {
  authorization: AgentAuthorizationOutcome;
  host: AgentTrustOutcome;
  origin: AgentTrustOutcome;
  rateLimit: AgentRateLimitOutcome;
}

export type AgentGuardFailureCode =
  | "agent_method_not_allowed"
  | "agent_content_type_invalid"
  | "agent_body_too_large"
  | "agent_request_invalid"
  | "agent_request_untrusted_host"
  | "agent_request_untrusted_origin"
  | "agent_rate_limited"
  | "agent_unauthorized"
  | "agent_runtime_incompatible";

export type AgentRequestGuardResult =
  | { ok: true; policy: AgentRequestPolicyOutcome }
  | { ok: false; code: AgentGuardFailureCode; policy: AgentRequestPolicyOutcome };

export type ReadAgentRequestBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; code: "agent_body_too_large" | "agent_request_invalid" };

export type ValidateAgentRequestResult =
  | { ok: true; request: AgentRuntimeProposeRequest }
  | { ok: false; code: "agent_runtime_incompatible" | "agent_request_invalid" };

export type AuthorizeAgentRequestResult =
  | { ok: true; authorization: "authorized" | "dev_bypass" }
  | { ok: false; code: "agent_unauthorized"; authorization: "rejected" | "not_configured" };

type UnknownRecord = Record<string, unknown>;

interface RateLimitBucket {
  count: number;
  expiresAt: number;
}

const localhostNames = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const redactionActions = new Set(["include", "mask", "omit"]);
const contextBudgetPolicyKeys = [
  "maxWritableNodes",
  "maxReadonlyContextNodes",
  "maxAffectedPipes",
  "maxMaterials",
  "maxExtraContextItems",
  "maxSafeContextChars",
] as const;
const contextCountKeys = [
  "writableNodes",
  "readonlyNodes",
  "affectedPipes",
  "materials",
  "extraContext",
] as const;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePositiveInteger(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value) || value === undefined) return fallback;
  return Math.max(1, Math.trunc(value));
}

function normalizeNonNegativeInteger(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function normalizeHost(value: string): string | undefined {
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : undefined;
}

function requestUrl(request: Request): URL | undefined {
  try {
    return new URL(request.url);
  } catch {
    return undefined;
  }
}

function normalizeOrigin(value: string): string | undefined {
  try {
    const parsed = new URL(value);
    if (parsed.origin === "null") return undefined;
    return parsed.origin.toLowerCase();
  } catch {
    return undefined;
  }
}

function isTrustedHost(request: Request, trustedHosts: readonly string[] | undefined): boolean {
  if (trustedHosts === undefined) return true;
  const url = requestUrl(request);
  if (url === undefined) return false;
  const host = url.host.toLowerCase();
  const hostname = url.hostname.toLowerCase();
  return trustedHosts.some((entry) => {
    if (typeof entry !== "string") return false;
    const normalized = normalizeHost(entry);
    return normalized === host || normalized === hostname;
  });
}

function isTrustedOrigin(request: Request, trustedOrigins: readonly string[] | undefined): boolean {
  if (trustedOrigins === undefined) return true;
  const origin = request.headers.get("origin");
  const normalizedOrigin = origin === null ? undefined : normalizeOrigin(origin);
  if (normalizedOrigin === undefined) return false;
  return trustedOrigins.some(
    (entry) => typeof entry === "string" && normalizeOrigin(entry) === normalizedOrigin,
  );
}

function declaredBodyIsTooLarge(request: Request, bodyLimitBytes: number): boolean {
  return declaredContentLengthExceeds(request.headers, bodyLimitBytes);
}

function defaultRateLimitKey(params: AgentRateLimitKeyParams): string {
  const remoteAddress = params.context.remoteAddress?.trim();
  if (remoteAddress && remoteAddress.length > 0) return `remote:${remoteAddress}`;
  const url = requestUrl(params.request);
  return `host:${url?.host.toLowerCase() ?? "unknown"}`;
}

function isLocalhostUrl(url: URL): boolean {
  return localhostNames.has(url.hostname.toLowerCase());
}

function isLoopbackRemoteAddress(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized.length === 0) return false;
  if (normalized === "::1") return true;

  const address = normalized.startsWith("::ffff:")
    ? normalized.slice("::ffff:".length)
    : normalized;
  const parts = address.split(".");
  if (parts.length !== 4 || parts[0] !== "127") return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const octet = Number(part);
    return octet >= 0 && octet <= 255;
  });
}

function isExplicitLocalDemoRequest(
  request: Request,
  context: AgentHandlerRequestContext,
  policy: ResolvedAgentRequestPolicy,
): boolean {
  if (policy.environment !== "development" || policy.localDemo?.enabled !== true) return false;
  if (!isLoopbackRemoteAddress(context.remoteAddress)) return false;
  const url = requestUrl(request);
  const originValue = request.headers.get("origin");
  const origin = originValue === null ? undefined : normalizeOrigin(originValue);
  if (url === undefined || origin === undefined) return false;

  try {
    return isLocalhostUrl(url) && isLocalhostUrl(new URL(origin));
  } catch {
    return false;
  }
}

function emptyPolicyOutcome(): AgentRequestPolicyOutcome {
  return {
    authorization: "not_configured",
    host: "not_configured",
    origin: "not_configured",
    rateLimit: "not_configured",
  };
}

function failure(
  code: AgentGuardFailureCode,
  policy: AgentRequestPolicyOutcome,
): AgentRequestGuardResult {
  return { ok: false, code, policy };
}

function hasStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function hasCountRecord(value: unknown): boolean {
  return (
    isRecord(value) && contextCountKeys.every((key) => normalizeNonNegativeInteger(value[key]))
  );
}

function hasBudgetMetadata(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const policy = value.policy;
  if (!isRecord(policy)) return false;
  if (!contextBudgetPolicyKeys.every((key) => normalizeNonNegativeInteger(policy[key]))) {
    return false;
  }
  return (
    hasCountRecord(value.originalCounts) &&
    hasCountRecord(value.includedCounts) &&
    normalizeNonNegativeInteger(value.totalChars) &&
    typeof value.truncatedByCharBudget === "boolean"
  );
}

function hasRedactionMetadata(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value.entries)) return false;
  if (!hasStringArray(value.maskedFields) || !hasStringArray(value.omittedFields)) return false;
  return value.entries.every(
    (entry) =>
      isRecord(entry) &&
      typeof entry.field === "string" &&
      typeof entry.action === "string" &&
      redactionActions.has(entry.action),
  );
}

function hasContextStructure(value: unknown): value is AgentCanvasContext {
  if (!isRecord(value) || !isRecord(value.protocol) || !isRecord(value.target)) return false;
  if (!hasRedactionMetadata(value.redaction) || !hasBudgetMetadata(value.budget)) return false;
  return [
    value.writableNodes,
    value.readonlyNodes,
    value.affectedPipes,
    value.materials,
    value.extraContext,
    value.warnings,
    value.skipped,
  ].every(Array.isArray);
}

function hasValidPromptMetadata(value: unknown): boolean {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  if (value.locale !== undefined && typeof value.locale !== "string") return false;
  if (
    value.source !== undefined &&
    value.source !== "vue" &&
    value.source !== "react" &&
    value.source !== "playground" &&
    value.source !== "host"
  ) {
    return false;
  }
  return value.correlationId === undefined || typeof value.correlationId === "string";
}

function strippedPromptMetadata(
  value: UnknownRecord | undefined,
): AgentRuntimeProposeRequest["promptMetadata"] {
  if (value === undefined) return undefined;
  const locale = typeof value.locale === "string" ? value.locale : undefined;
  const source =
    value.source === "vue" ||
    value.source === "react" ||
    value.source === "playground" ||
    value.source === "host"
      ? value.source
      : undefined;
  if (locale === undefined && source === undefined) return undefined;
  return {
    ...(locale === undefined ? {} : { locale }),
    ...(source === undefined ? {} : { source }),
  };
}

export function resolveAgentRequestPolicy(
  policy: AgentRequestPolicy | undefined,
): ResolvedAgentRequestPolicy {
  return {
    environment: policy?.environment === "development" ? "development" : "production",
    trustedHosts: policy?.trustedHosts,
    trustedOrigins: policy?.trustedOrigins,
    bodyLimitBytes: normalizePositiveInteger(
      policy?.bodyLimitBytes,
      defaultAgentRequestBodyLimitBytes,
    ),
    promptMaxChars: normalizePositiveInteger(policy?.promptMaxChars, defaultAgentPromptMaxChars),
    rateLimit: policy?.rateLimit,
    authorizeRequest: policy?.authorizeRequest,
    localDemo: policy?.localDemo,
  };
}

export function createInMemoryRateLimiter(options: AgentRateLimitOptions): AgentRateLimiter {
  const maxRequests = normalizePositiveInteger(options.maxRequests, 30);
  const windowMs = normalizePositiveInteger(options.windowMs, 60_000);
  const maxEntries = normalizePositiveInteger(options.maxEntries, 256);
  const buckets = new Map<string, RateLimitBucket>();

  function evictExpired(now: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.expiresAt <= now) buckets.delete(key);
    }
  }

  function evictOldest(): void {
    let oldestKey: string | undefined;
    let oldestExpiry = Number.POSITIVE_INFINITY;
    for (const [key, bucket] of buckets) {
      if (bucket.expiresAt < oldestExpiry) {
        oldestKey = key;
        oldestExpiry = bucket.expiresAt;
      }
    }
    if (oldestKey !== undefined) buckets.delete(oldestKey);
  }

  return {
    consume(key: string): boolean {
      const now = Date.now();
      evictExpired(now);
      const current = buckets.get(key);
      if (current !== undefined) {
        if (current.count >= maxRequests) return false;
        current.count += 1;
        return true;
      }

      if (buckets.size >= maxEntries) evictOldest();
      buckets.set(key, { count: 1, expiresAt: now + windowMs });
      return true;
    },
  };
}

export function checkAgentRequestGuards(params: {
  request: Request;
  context: AgentHandlerRequestContext;
  policy: ResolvedAgentRequestPolicy;
  rateLimiter?: AgentRateLimiter;
}): AgentRequestGuardResult {
  const outcome = emptyPolicyOutcome();
  if (params.request.method.toUpperCase() !== "POST") {
    return failure("agent_method_not_allowed", outcome);
  }
  if (!hasJsonContentType(params.request.headers)) {
    return failure("agent_content_type_invalid", outcome);
  }
  if (declaredBodyIsTooLarge(params.request, params.policy.bodyLimitBytes)) {
    return failure("agent_body_too_large", outcome);
  }

  if (params.policy.trustedHosts !== undefined) {
    if (!isTrustedHost(params.request, params.policy.trustedHosts)) {
      return failure("agent_request_untrusted_host", { ...outcome, host: "rejected" });
    }
    outcome.host = "trusted";
  }
  if (params.policy.trustedOrigins !== undefined) {
    if (!isTrustedOrigin(params.request, params.policy.trustedOrigins)) {
      return failure("agent_request_untrusted_origin", { ...outcome, origin: "rejected" });
    }
    outcome.origin = "trusted";
  }

  if (params.policy.rateLimit !== undefined && params.rateLimiter !== undefined) {
    let key: string;
    try {
      key =
        params.policy.rateLimit.getKey?.({
          request: params.request,
          context: params.context,
        }) ?? defaultRateLimitKey({ request: params.request, context: params.context });
    } catch {
      return failure("agent_rate_limited", { ...outcome, rateLimit: "rejected" });
    }
    if (!params.rateLimiter.consume(key)) {
      return failure("agent_rate_limited", { ...outcome, rateLimit: "rejected" });
    }
    outcome.rateLimit = "allowed";
  }

  return { ok: true, policy: outcome };
}

export async function authorizeAgentRequest(params: {
  request: Request;
  context: AgentHandlerRequestContext;
  policy: ResolvedAgentRequestPolicy;
}): Promise<AuthorizeAgentRequestResult> {
  if (params.policy.authorizeRequest !== undefined) {
    try {
      const authorized = await params.policy.authorizeRequest(params.request, params.context);
      return authorized === true
        ? { ok: true, authorization: "authorized" }
        : { ok: false, code: "agent_unauthorized", authorization: "rejected" };
    } catch {
      return { ok: false, code: "agent_unauthorized", authorization: "rejected" };
    }
  }

  if (
    params.policy.localDemo?.allowUnauthenticatedDev === true &&
    isExplicitLocalDemoRequest(params.request, params.context, params.policy)
  ) {
    return { ok: true, authorization: "dev_bypass" };
  }

  return { ok: false, code: "agent_unauthorized", authorization: "not_configured" };
}

export function canUseRawPromptForDemo(params: {
  request: Request;
  context: AgentHandlerRequestContext;
  policy: ResolvedAgentRequestPolicy;
}): boolean {
  return (
    params.policy.localDemo?.allowRawPromptForDemo === true &&
    isExplicitLocalDemoRequest(params.request, params.context, params.policy)
  );
}

export async function readAgentRequestJsonBody(params: {
  request: Request;
  bodyLimitBytes: number;
}): Promise<ReadAgentRequestBodyResult> {
  if (declaredBodyIsTooLarge(params.request, params.bodyLimitBytes)) {
    return { ok: false, code: "agent_body_too_large" };
  }
  if (params.request.body === null) return { ok: false, code: "agent_request_invalid" };

  const reader = params.request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytesRead = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytesRead += chunk.value.byteLength;
      if (bytesRead > params.bodyLimitBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, code: "agent_body_too_large" };
      }
      chunks.push(chunk.value);
    }
  } catch {
    return { ok: false, code: "agent_request_invalid" };
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(bytesRead);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(body)) as unknown };
  } catch {
    return { ok: false, code: "agent_request_invalid" };
  }
}

export function validateAgentProposeRequest(params: {
  value: unknown;
  promptMaxChars: number;
}): ValidateAgentRequestResult {
  if (!isRecord(params.value) || typeof params.value.userPrompt !== "string") {
    return { ok: false, code: "agent_request_invalid" };
  }
  if (params.value.userPrompt.length > params.promptMaxChars) {
    return { ok: false, code: "agent_request_invalid" };
  }
  if (!hasValidPromptMetadata(params.value.promptMetadata)) {
    return { ok: false, code: "agent_request_invalid" };
  }
  if (!hasContextStructure(params.value.context)) {
    return { ok: false, code: "agent_request_invalid" };
  }

  const topLevelCompatibility = checkAgentRuntimeCompatibility({
    agentRuntimeProtocolVersion: params.value.agentRuntimeProtocolVersion,
    canvasIntentIrVersion: params.value.canvasIntentIrVersion,
  });
  const contextCompatibility = checkAgentRuntimeCompatibility({
    agentRuntimeProtocolVersion: params.value.context.protocol.agentRuntimeProtocolVersion,
    canvasIntentIrVersion: params.value.context.protocol.canvasIntentIrVersion,
  });
  if (!topLevelCompatibility.compatible || !contextCompatibility.compatible) {
    return { ok: false, code: "agent_runtime_incompatible" };
  }

  const promptMetadata = isRecord(params.value.promptMetadata)
    ? strippedPromptMetadata(params.value.promptMetadata)
    : undefined;

  return {
    ok: true,
    request: {
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      userPrompt: params.value.userPrompt,
      ...(promptMetadata === undefined ? {} : { promptMetadata }),
      context: params.value.context,
    },
  };
}
