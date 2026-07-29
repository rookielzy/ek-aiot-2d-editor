import {
  hashCanonicalValue,
  negotiatePlanningCapabilities,
  type AgentServerEvent,
  type AgentTurnRequest,
  type PlanningCapabilities,
} from "@ek-aiot/2d-editor-agent";
import { randomUUID } from "node:crypto";
import type { BaseCheckpointSaver } from "@langchain/langgraph";

import { createPlanningGraph } from "../graph/planning-graph.js";
import type {
  PlanningAttemptObservation,
  PlanningAttemptTracePayload,
  PlanningAttemptTraceRecord,
  PlanningDiagnosticLogger,
  PlanningTraceSink,
} from "../observability/types.js";
import type { PlanningModelPort } from "../providers/types.js";

type SessionStatus = "idle" | "running" | "awaiting_clarification" | "ready" | "failed";

type IdempotencyRecord = {
  readonly requestHash: string;
  readonly events: readonly AgentServerEvent[];
};

type PlanningSession = {
  readonly id: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly promptRevision: "canvas-agent-prompts-v1";
  readonly planSchemaVersion: 1;
  readonly idempotency: Map<string, IdempotencyRecord>;
  lastRequestSequence: number;
  lastAccessedAt: number;
  status: SessionStatus;
  activeController: AbortController | null;
};

export class PlanningSessionError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus: number) {
    super(message);
    this.name = "PlanningSessionError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function narrowedCapabilities(capabilities: PlanningCapabilities): PlanningCapabilities | null {
  const negotiation = negotiatePlanningCapabilities(capabilities, {
    supportedPlanSchemaVersions: [1],
    supportedOperations: [
      "create_devices",
      "update_devices",
      "delete_devices",
      "layout_devices",
      "connect_ports",
      "disconnect_ports",
      "upsert_bindings",
      "delete_bindings",
    ],
  });
  if (negotiation.status === "incompatible") return null;
  return {
    ...capabilities,
    supportedPlanSchemaVersions: [negotiation.planSchemaVersion],
    supportedOperations: negotiation.operations,
  };
}

function terminalStatus(event: AgentServerEvent): SessionStatus | null {
  if (event.stage === "ready") return "ready";
  if (event.stage === "awaiting_clarification") return "awaiting_clarification";
  if (event.stage === "failed") return "failed";
  return null;
}

function diagnosticIdFrom(factory: () => string): string {
  try {
    const value = factory();
    if (/^[A-Za-z0-9._-]{1,128}$/u.test(value) && /[^.]/u.test(value)) return value;
  } catch {
    // Fall through to the server-owned source.
  }
  return randomUUID();
}

export function createPlanningSessionService(options: {
  readonly model: PlanningModelPort;
  readonly checkpointer?: BaseCheckpointSaver;
  readonly idleTtlMs: number;
  readonly idFactory?: () => string;
  readonly diagnosticIdFactory?: () => string;
  readonly now?: () => number;
  readonly traceSink?: PlanningTraceSink;
  readonly diagnosticLogger?: PlanningDiagnosticLogger;
}) {
  const sessions = new Map<string, PlanningSession>();
  const idempotencyIndex = new Map<
    string,
    { readonly sessionId: string; readonly record: IdempotencyRecord }
  >();
  const now = options.now ?? Date.now;
  const graph = createPlanningGraph({
    model: options.model,
    checkpointer: options.checkpointer,
    now,
  });
  const idFactory = options.idFactory ?? randomUUID;
  const diagnosticIdFactory = options.diagnosticIdFactory ?? randomUUID;

  const traceFailOpen = (record: Parameters<PlanningTraceSink["record"]>[0], payload: unknown) => {
    if (!options.traceSink) return;
    void Promise.resolve()
      .then(() => options.traceSink?.record(record, payload))
      .catch(() => undefined);
  };

  const expireIdleSessions = async (): Promise<number> => {
    const cutoff = now() - options.idleTtlMs;
    let expired = 0;
    for (const [sessionId, session] of sessions) {
      if (session.activeController || session.lastAccessedAt > cutoff) continue;
      try {
        await graph.deleteThread(sessionId);
      } catch {
        continue;
      }
      sessions.delete(sessionId);
      for (const key of session.idempotency.keys()) idempotencyIndex.delete(key);
      expired += 1;
    }
    return expired;
  };

  const createSession = (): PlanningSession => {
    const id = idFactory();
    if (!id || sessions.has(id))
      throw new Error("Session ID factory returned a duplicate or empty ID");
    const session: PlanningSession = {
      id,
      providerId: options.model.providerId,
      modelId: options.model.modelId,
      promptRevision: "canvas-agent-prompts-v1",
      planSchemaVersion: 1,
      idempotency: new Map(),
      lastRequestSequence: -1,
      lastAccessedAt: now(),
      status: "idle",
      activeController: null,
    };
    sessions.set(id, session);
    return session;
  };

  return {
    async *streamTurn(
      request: AgentTurnRequest,
      signal?: AbortSignal,
    ): AsyncIterable<AgentServerEvent> {
      await expireIdleSessions();
      const requestHash = await hashCanonicalValue(request);
      const indexed = idempotencyIndex.get(request.idempotencyKey);
      if (indexed) {
        if (request.planningSessionId !== null && request.planningSessionId !== indexed.sessionId) {
          throw new PlanningSessionError(
            "IDEMPOTENCY_CONFLICT",
            "Idempotency key belongs to a different planning session",
            409,
          );
        }
        if (indexed.record.requestHash !== requestHash) {
          throw new PlanningSessionError(
            "IDEMPOTENCY_CONFLICT",
            "Idempotency key was already used for a different request",
            409,
          );
        }
        yield* indexed.record.events;
        return;
      }

      const session = request.planningSessionId
        ? sessions.get(request.planningSessionId)
        : createSession();
      if (!session)
        throw new PlanningSessionError("SESSION_NOT_FOUND", "Planning session not found", 404);
      if (session.activeController) {
        throw new PlanningSessionError(
          "SESSION_BUSY",
          "Only one planning run may be active per session",
          409,
        );
      }
      if (request.sequence <= session.lastRequestSequence) {
        throw new PlanningSessionError(
          "STALE_TURN_SEQUENCE",
          "Turn sequence must increase strictly within a planning session",
          409,
        );
      }

      const capabilities = narrowedCapabilities(request.capabilities);
      const startedAt = now();
      const diagnosticId = diagnosticIdFrom(diagnosticIdFactory);
      const previousRequestSequence = session.lastRequestSequence;
      const previousSessionStatus = session.status;
      const resumeClarification = session.status === "awaiting_clarification";
      const controller = new AbortController();
      const combinedSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      const events: AgentServerEvent[] = [];
      let eventSequence = 0;
      session.activeController = controller;
      session.status = "running";
      session.lastRequestSequence = request.sequence;
      session.lastAccessedAt = startedAt;
      const emit = (
        event: Omit<AgentServerEvent, "planningSessionId" | "sequence">,
      ): AgentServerEvent =>
        ({
          ...event,
          planningSessionId: session.id,
          sequence: eventSequence++,
        }) as AgentServerEvent;
      const observeAttempt = (observation: PlanningAttemptObservation): void => {
        const issues = (observation.validationFeedback?.issues ?? []) as readonly {
          readonly code: string;
          readonly path: string;
        }[];
        const record: PlanningAttemptTraceRecord = {
          name: "planning.attempt",
          diagnosticId,
          planningSessionId: session.id,
          turnId: request.turnId,
          providerId: session.providerId,
          modelId: session.modelId,
          attempt: observation.attempt,
          purpose: observation.purpose,
          outcome: observation.outcome,
          issueCount: issues.length,
          issueCodes: issues.map((issue) => issue.code),
          issuePaths: issues.map((issue) => issue.path),
          durationMs: observation.durationMs,
        };
        const payload: PlanningAttemptTracePayload = {
          candidatePlan: observation.candidatePlan,
          previousPlan: observation.previousPlan,
          inputFeedback: observation.inputFeedback,
          validationFeedback: observation.validationFeedback,
        };
        traceFailOpen(record, options.traceSink?.includePayloads ? payload : undefined);
        try {
          options.diagnosticLogger?.record(
            record,
            options.diagnosticLogger.includePayloads ? payload : undefined,
          );
        } catch {
          // Diagnostics are fail-open just like tracing.
        }
      };

      try {
        if (!capabilities) {
          const failed = emit({
            stage: "failed",
            error: {
              code: "PLAN_SCHEMA_INCOMPATIBLE",
              message: "Browser and server planning capabilities are incompatible",
              retryable: false,
              diagnosticId,
            },
          });
          events.push(failed);
          yield failed;
        } else {
          for await (const event of graph.streamTurn({
            threadId: session.id,
            userMessage: request.userMessage,
            projection: request.projection,
            capabilities,
            diagnosticId,
            onAttempt: observeAttempt,
            compilerFeedback: request.compilerFeedback,
            resumeClarification,
            signal: combinedSignal,
          })) {
            const transportEvent = emit(event);
            events.push(transportEvent);
            yield transportEvent;
          }
        }
      } catch (error) {
        const failed = emit({
          stage: "failed",
          error: isAbortError(error)
            ? { code: "CANCELLED", message: "Planning was cancelled", retryable: true }
            : {
                code: "PLANNING_FAILED",
                message: error instanceof Error ? error.message : "Planning failed",
                retryable: true,
                diagnosticId,
              },
        });
        events.push(failed);
        yield failed;
      } finally {
        session.activeController = null;
        session.lastAccessedAt = now();
        const terminal = events.at(-1);
        const completedStatus = terminal ? terminalStatus(terminal) : null;
        if (!completedStatus) {
          controller.abort();
          session.status = previousSessionStatus;
          session.lastRequestSequence = previousRequestSequence;
        } else {
          session.status = completedStatus;
          const shouldCache = terminal.stage !== "failed" || !terminal.error.retryable;
          if (shouldCache) {
            const record = { requestHash, events: Object.freeze([...events]) };
            session.idempotency.set(request.idempotencyKey, record);
            idempotencyIndex.set(request.idempotencyKey, { sessionId: session.id, record });
          } else {
            session.lastRequestSequence = previousRequestSequence;
          }
          traceFailOpen(
            {
              name: "planning.turn",
              diagnosticId,
              planningSessionId: session.id,
              turnId: request.turnId,
              providerId: session.providerId,
              modelId: session.modelId,
              outcome:
                terminal.stage === "ready"
                  ? "ready"
                  : terminal.stage === "awaiting_clarification"
                    ? "awaiting_clarification"
                    : "failed",
              eventCount: events.length,
              durationMs: Math.max(0, now() - startedAt),
            },
            options.traceSink?.includePayloads ? { request, events } : undefined,
          );
        }
      }
    },
    cancelSession(sessionId: string): boolean {
      const controller = sessions.get(sessionId)?.activeController;
      if (!controller) return false;
      controller.abort();
      return true;
    },
    expireIdleSessions,
  };
}
