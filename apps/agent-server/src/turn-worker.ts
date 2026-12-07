import { createUuid } from "@ek-aiot/uuid";
import { isDeepStrictEqual } from "node:util";

import { sql, type Kysely, type Selectable, type Transaction } from "kysely";

import { appendAgentEvent as appendPersistedAgentEvent } from "./application.js";
import { AgentDocumentAccessDeniedError } from "./authorization.js";
import { jsonbValue, type AgentDatabase, type AgentTurnsTable } from "./database.js";
import { AgentModelError, modelRetryDelay } from "./model-error.js";
import { loadModelContextProjection } from "./model-context-repository.js";
import type {
  AgentModelEditorToolCall,
  ModelContextProjection,
  ModelContextProjectionOptions,
} from "./model-context.js";
import { agentToolArgumentsHash } from "./tool-identity.js";
import {
  isPersistentCanvasToolName,
  isReadOnlyEditorToolCall,
  parseAgentEditorToolCall,
  parseAgentPlanToolCall,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type AgentConversationSettings,
  type AgentPlanStep,
  type AgentPlanToolCall,
  type ReadOnlyEditorToolCall,
} from "@ek-aiot/agent-protocol";

export type { AgentModelEditorToolCall } from "./model-context.js";

export interface AgentModelInput {
  attemptId: string;
  turnId: string;
  documentRef: string;
  conversationId: string;
  userMessage: string;
  toolResults: AgentEditorToolResult[];
  thinkingSettings: AgentConversationSettings;
  context: ModelContextProjection;
  signal: AbortSignal;
}

export interface AgentModelDelta {
  kind: "reasoning" | "assistant";
  text: string;
}

export interface AgentModelStream {
  emit(delta: AgentModelDelta): Promise<void>;
}

export interface AgentModelUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
  cachedPromptTokens?: number;
}

export type AgentModelResult =
  | {
      status: "completed";
      reasoning?: string;
      reply: string;
      usage?: AgentModelUsage;
    }
  | {
      status: "failed";
      error: {
        code: string;
        message: string;
      };
    }
  | {
      status: "continue";
      reasoning?: string;
      reply?: string;
      toolCalls: Array<AgentPlanToolCall | AgentModelEditorToolCall>;
      usage?: AgentModelUsage;
    };

export interface AgentModel {
  generate(input: AgentModelInput, stream: AgentModelStream): Promise<AgentModelResult>;
}

type ScriptedModelStep =
  | AgentModelResult
  | ((
      input: AgentModelInput,
      stream: AgentModelStream,
    ) => AgentModelResult | Promise<AgentModelResult>);

export interface TurnWorker {
  processTurn(turnId: string): Promise<{
    status:
      | "completed"
      | "failed"
      | "stopped"
      | "superseded"
      | "awaiting_continue"
      | "awaiting_tool_result"
      | "awaiting_write_lease"
      | "awaiting_clarification"
      | "already_terminal";
  }>;
  interruptTurn(turnId: string): void;
}

export interface CreateTurnWorkerOptions {
  clock?: () => Date;
  eventId?: () => string;
  attemptId?: () => string;
  editorToolCallId?: () => string;
  maxModelAttempts?: number;
  modelRetryBaseDelayMs?: number;
  modelRetryMaxDelayMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  modelContext?: ModelContextProjectionOptions;
  protocolVersion?: 1 | 2;
}

export function createFakeAgentModel(
  generate: (
    input: AgentModelInput,
    stream: AgentModelStream,
  ) => AgentModelResult | Promise<AgentModelResult>,
): AgentModel {
  return { generate: async (input, stream) => generate(input, stream) };
}

export function createScriptedAgentModel(script: readonly ScriptedModelStep[]): AgentModel {
  let nextStep = 0;
  return createFakeAgentModel(async (input, stream) => {
    const step = script[nextStep];
    if (!step) throw new Error("The scripted Agent model has no result for this invocation.");
    nextStep += 1;
    return typeof step === "function" ? step(input, stream) : step;
  });
}

function userMessageFromPayload(payload: Record<string, unknown>): string {
  const content = payload.content;
  if (typeof content !== "string") {
    throw new Error("The persisted turn has no valid user message content.");
  }
  return content;
}

function persistentEffectArguments(argumentsValue: object): unknown {
  const effectArguments = structuredClone(argumentsValue) as Record<string, unknown>;
  delete effectArguments.expectedRevision;
  delete effectArguments.fencingToken;
  return effectArguments;
}

function isTerminal(
  status: AgentTurnsTable["status"],
): status is
  | "completed"
  | "partially_completed"
  | "reconciliation_required"
  | "stopped"
  | "failed"
  | "interrupted" {
  return (
    status === "completed" ||
    status === "partially_completed" ||
    status === "reconciliation_required" ||
    status === "stopped" ||
    status === "failed" ||
    status === "interrupted"
  );
}

class TurnSupersededError extends Error {}
class RuntimeBudgetExceededError extends Error {}

function planIdForTurn(turnId: string): string {
  return `${turnId}:plan`;
}

function isPlanToolCall(
  toolCall: AgentPlanToolCall | AgentModelEditorToolCall,
): toolCall is AgentPlanToolCall {
  return toolCall.name === "plan.replace" || toolCall.name === "plan.update_step";
}

function isReadOnlyModelEditorToolCall(
  toolCall: AgentModelEditorToolCall,
): toolCall is ReadOnlyEditorToolCall {
  return isReadOnlyEditorToolCall(toolCall as AgentEditorToolCall);
}

export function createTurnWorker(
  database: Kysely<AgentDatabase>,
  model: AgentModel,
  options: CreateTurnWorkerOptions = {},
): TurnWorker {
  const clock = options.clock ?? (() => new Date());
  const eventId = options.eventId ?? createUuid;
  const protocolVersion = options.protocolVersion ?? 1;
  const appendAgentEvent = (
    transaction: Transaction<AgentDatabase>,
    persistedEventId: string,
    input: Parameters<typeof appendPersistedAgentEvent>[2],
  ) => appendPersistedAgentEvent(transaction, persistedEventId, input, protocolVersion);
  const attemptId = options.attemptId ?? createUuid;
  const editorToolCallId = options.editorToolCallId ?? createUuid;
  const maxModelAttempts = options.maxModelAttempts ?? 2;
  const modelRetryBaseDelayMs = options.modelRetryBaseDelayMs ?? 250;
  const modelRetryMaxDelayMs = options.modelRetryMaxDelayMs ?? 2_000;
  const sleep =
    options.sleep ??
    ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const activeControllers = new Map<string, AbortController>();
  if (!Number.isInteger(maxModelAttempts) || maxModelAttempts < 1) {
    throw new Error("maxModelAttempts must be a positive integer.");
  }
  if (!Number.isInteger(modelRetryBaseDelayMs) || modelRetryBaseDelayMs < 0) {
    throw new Error("modelRetryBaseDelayMs must be a non-negative integer.");
  }
  if (!Number.isInteger(modelRetryMaxDelayMs) || modelRetryMaxDelayMs < modelRetryBaseDelayMs) {
    throw new Error("modelRetryMaxDelayMs must be an integer no smaller than the base delay.");
  }

  async function processPlanToolCall(
    connection: Kysely<AgentDatabase>,
    turn: Selectable<AgentTurnsTable>,
    candidate: AgentPlanToolCall,
    modelAttemptId: string | null,
  ): Promise<void> {
    const toolCall = parseAgentPlanToolCall(candidate);
    await connection.transaction().execute(async (transaction) => {
      const execution = await transaction
        .selectFrom("agent_turns")
        .select(["status", "generation"])
        .where("turn_id", "=", turn.turn_id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (execution.status !== "running" || execution.generation !== turn.generation) {
        throw new TurnSupersededError();
      }
      const duplicate = await transaction
        .selectFrom("agent_plan_tool_calls")
        .select(["name", "arguments"])
        .where("tool_call_id", "=", toolCall.toolCallId)
        .executeTakeFirst();
      if (duplicate) {
        if (
          duplicate.name !== toolCall.name ||
          !isDeepStrictEqual(duplicate.arguments, toolCall.arguments)
        ) {
          throw new Error("plan toolCallId was reused with different arguments.");
        }
        return;
      }

      const current = await transaction
        .selectFrom("agent_plan_versions")
        .select(["version", "steps"])
        .where("plan_id", "=", planIdForTurn(turn.turn_id))
        .orderBy("version", "desc")
        .executeTakeFirst();
      let steps: AgentPlanStep[];
      let change: "created" | "replanned" | "step_updated";
      if (toolCall.name === "plan.replace") {
        const stepIds = new Set(toolCall.arguments.steps.map((step) => step.stepId));
        if (stepIds.size !== toolCall.arguments.steps.length) {
          throw new Error("plan.replace requires unique stepId values.");
        }
        steps = toolCall.arguments.steps.map((step) => ({ ...step }));
        change = current ? "replanned" : "created";
      } else {
        if (!current) throw new Error("plan.update_step requires an existing plan.");
        let found = false;
        steps = current.steps.map((step) => {
          if (step.stepId !== toolCall.arguments.stepId) return step;
          found = true;
          return { ...step, status: toolCall.arguments.status };
        });
        if (!found) throw new Error("plan.update_step targeted an unknown stepId.");
        change = "step_updated";
      }

      const version = (current?.version ?? 0) + 1;
      const occurredAt = clock();
      await transaction
        .insertInto("agent_plan_versions")
        .values({
          plan_id: planIdForTurn(turn.turn_id),
          turn_id: turn.turn_id,
          version,
          change,
          steps: jsonbValue(steps),
          created_at: occurredAt,
        })
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto("agent_plan_tool_calls")
        .values({
          tool_call_id: toolCall.toolCallId,
          turn_id: turn.turn_id,
          attempt_id: modelAttemptId,
          name: toolCall.name,
          arguments: toolCall.arguments,
          plan_version: version,
          created_at: occurredAt,
        })
        .executeTakeFirstOrThrow();
      await appendAgentEvent(transaction, eventId(), {
        eventType: change === "created" ? "plan.created" : "plan.updated",
        documentRef: turn.document_ref,
        conversationId: turn.conversation_id,
        turnId: turn.turn_id,
        ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
        occurredAt,
        causationId: toolCall.toolCallId,
        correlationId: turn.turn_id,
        payload: {
          planId: planIdForTurn(turn.turn_id),
          version,
          ...(current ? { previousVersion: current.version } : {}),
          change,
          steps,
        },
      });
    });
  }

  async function appendContentDelta(
    connection: Kysely<AgentDatabase>,
    turn: Selectable<AgentTurnsTable>,
    expectedGeneration: number,
    currentAttemptId: string,
    accumulated: Map<AgentModelDelta["kind"], string>,
    delta: AgentModelDelta,
  ): Promise<void> {
    if (!delta.text) return;
    const current = await connection
      .selectFrom("agent_turns")
      .select(["status", "generation"])
      .where("turn_id", "=", turn.turn_id)
      .executeTakeFirstOrThrow();
    if (current.status !== "running" || current.generation !== expectedGeneration) {
      throw new TurnSupersededError();
    }
    const text = `${accumulated.get(delta.kind) ?? ""}${delta.text}`;
    accumulated.set(delta.kind, text);
    const occurredAt = clock();
    await connection
      .insertInto("agent_content_blocks")
      .values({
        block_id: `${turn.turn_id}:${delta.kind}`,
        attempt_id: currentAttemptId,
        document_ref: turn.document_ref,
        conversation_id: turn.conversation_id,
        turn_id: turn.turn_id,
        kind: delta.kind,
        status: "active",
        text,
        created_at: occurredAt,
        updated_at: occurredAt,
        completed_at: null,
      })
      .onConflict((conflict) =>
        conflict.columns(["block_id", "attempt_id"]).doUpdateSet({
          status: "active",
          text,
          updated_at: occurredAt,
          completed_at: null,
        }),
      )
      .executeTakeFirstOrThrow();
  }

  async function interruptAttempt(
    connection: Kysely<AgentDatabase>,
    turnId: string,
    currentAttemptId: string,
  ): Promise<void> {
    const occurredAt = clock();
    await connection
      .updateTable("agent_content_blocks")
      .set({ status: "interrupted", updated_at: occurredAt, completed_at: occurredAt })
      .where("turn_id", "=", turnId)
      .where("attempt_id", "=", currentAttemptId)
      .where("status", "=", "active")
      .execute();
  }

  async function processTurnLocked(
    connection: Kysely<AgentDatabase>,
    turnId: string,
  ): ReturnType<TurnWorker["processTurn"]> {
    const loadedTurn = await connection
      .selectFrom("agent_turns")
      .leftJoin(
        "agent_document_principals",
        "agent_document_principals.document_ref",
        "agent_turns.document_ref",
      )
      .selectAll("agent_turns")
      .select("agent_document_principals.principal_id")
      .where("turn_id", "=", turnId)
      .executeTakeFirst();
    if (!loadedTurn) return { status: "already_terminal" };
    if (!loadedTurn.principal_id) throw new AgentDocumentAccessDeniedError();
    let turn = loadedTurn;
    if (isTerminal(turn.status)) {
      return { status: turn.status === "stopped" ? "stopped" : "already_terminal" };
    }
    if (turn.status === "awaiting_continue") return { status: "awaiting_continue" };
    if (turn.status === "awaiting_tool_result") return { status: "awaiting_tool_result" };
    if (turn.status === "awaiting_write_lease") return { status: "awaiting_write_lease" };
    if (turn.status === "awaiting_clarification") return { status: "awaiting_clarification" };

    if (turn.status === "queued") {
      const occurredAt = clock();
      await connection.transaction().execute(async (transaction) => {
        const started = await transaction
          .updateTable("agent_turns")
          .set({ status: "running", runtime_started_at: occurredAt })
          .where("turn_id", "=", turnId)
          .where("status", "=", "queued")
          .where("generation", "=", turn.generation)
          .executeTakeFirst();
        if (started.numUpdatedRows !== 1n) throw new TurnSupersededError();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.started",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt,
          causationId: turnId,
          correlationId: turnId,
          payload: { status: "running" },
        });
      });
      turn = { ...turn, status: "running", runtime_started_at: occurredAt };
    } else if (turn.runtime_started_at === null) {
      const occurredAt = clock();
      await connection
        .updateTable("agent_turns")
        .set({ runtime_started_at: occurredAt })
        .where("turn_id", "=", turnId)
        .executeTakeFirstOrThrow();
      turn = { ...turn, runtime_started_at: occurredAt };
    }

    let modelContinuationsUsed = turn.budget_model_used;
    let toolCallsUsed = turn.budget_tool_used;
    let runtimeUsedMs = turn.budget_runtime_used_ms;
    let runtimeStartedAt = turn.runtime_started_at ?? clock();
    let pendingPlanToolCalls = [...turn.pending_plan_tool_calls];
    let pendingPlanAttemptId: string | null = null;
    let pendingReadToolCalls = [...turn.pending_read_tool_calls];
    let pendingReadToolAttemptId = turn.pending_read_tool_attempt_id;

    const persistedEditorToolCalls = await connection
      .selectFrom("agent_editor_tool_calls")
      .select(["name", "arguments", "status", "result", "provider_tool_call_id"])
      .where("turn_id", "=", turnId)
      .orderBy("created_at", "asc")
      .execute();
    const toolResults = persistedEditorToolCalls.flatMap((row) => {
      if (!row.result) return [];
      return [
        {
          ...structuredClone(row.result),
          toolCallId: row.provider_tool_call_id ?? row.result.toolCallId,
        } as AgentEditorToolResult,
      ];
    });
    const resumedFromPartial = Boolean(
      await connection
        .selectFrom("agent_events")
        .select("event_id")
        .where("turn_id", "=", turnId)
        .where("event_type", "=", "turn.partially_completed")
        .executeTakeFirst(),
    );

    function reuseCommittedEffect(candidate: AgentModelEditorToolCall): boolean {
      if (!resumedFromPartial || !isPersistentCanvasToolName(candidate.name)) return false;
      const completed = persistedEditorToolCalls.find(
        (row) =>
          row.status === "completed" &&
          row.result !== null &&
          row.name === candidate.name &&
          isDeepStrictEqual(
            persistentEffectArguments(row.arguments),
            persistentEffectArguments(candidate.arguments),
          ),
      );
      if (!completed?.result) return false;
      toolResults.push({
        ...structuredClone(completed.result),
        toolCallId: candidate.toolCallId,
      });
      return true;
    }

    async function accountRuntime(): Promise<void> {
      const boundary = clock();
      const nextRuntimeUsedMs =
        runtimeUsedMs + Math.max(0, boundary.getTime() - runtimeStartedAt.getTime());
      const updated = await connection
        .updateTable("agent_turns")
        .set({ budget_runtime_used_ms: nextRuntimeUsedMs, runtime_started_at: boundary })
        .where("turn_id", "=", turnId)
        .where("status", "=", "running")
        .where("generation", "=", turn.generation)
        .executeTakeFirst();
      if (updated.numUpdatedRows !== 1n) throw new TurnSupersededError();
      runtimeUsedMs = nextRuntimeUsedMs;
      runtimeStartedAt = boundary;
    }

    async function completedResultSummary(): Promise<string> {
      const plan = await connection
        .selectFrom("agent_plan_versions")
        .select("steps")
        .where("plan_id", "=", planIdForTurn(turnId))
        .orderBy("version", "desc")
        .executeTakeFirst();
      if (!plan) return "已保留当前回合已经完成的结果。";
      const completed = plan.steps.filter(
        (step) => step.status === "completed" || step.status === "skipped",
      ).length;
      return `已保留 ${completed}/${plan.steps.length} 个已处理计划步骤。`;
    }

    async function pauseForBudget(
      exhausted: "model_continuations" | "tool_calls" | "runtime_ms",
      used: number,
      limit: number,
    ): ReturnType<TurnWorker["processTurn"]> {
      await accountRuntime();
      const summary = await completedResultSummary();
      const budgetUsed = exhausted === "runtime_ms" ? runtimeUsedMs : used;
      return connection.transaction().execute(async (transaction) => {
        const current = await transaction
          .selectFrom("agent_turns")
          .select(["status", "generation"])
          .where("turn_id", "=", turnId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (current.status === "stopped") return { status: "stopped" };
        if (current.generation !== turn.generation) return { status: "superseded" };
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "awaiting_continue",
            budget_runtime_used_ms: runtimeUsedMs,
            runtime_started_at: null,
          })
          .where("turn_id", "=", turnId)
          .executeTakeFirstOrThrow();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.waiting",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt: clock(),
          causationId: turnId,
          correlationId: turnId,
          payload: {
            status: "awaiting_continue",
            budget: { exhausted, used: budgetUsed, limit },
            continueBudget: {
              modelContinuations: turn.budget_model_limit,
              toolCalls: turn.budget_tool_limit,
              runtimeMs: turn.budget_runtime_limit_ms,
            },
            summary,
          },
        });
        return { status: "awaiting_continue" };
      });
    }

    async function processPendingPlanTools(): Promise<
      Awaited<ReturnType<TurnWorker["processTurn"]>> | undefined
    > {
      while (pendingPlanToolCalls.length > 0) {
        await accountRuntime();
        if (runtimeUsedMs >= turn.budget_runtime_limit_ms) {
          return pauseForBudget("runtime_ms", runtimeUsedMs, turn.budget_runtime_limit_ms);
        }
        if (toolCallsUsed >= turn.budget_tool_limit) {
          return pauseForBudget("tool_calls", toolCallsUsed, turn.budget_tool_limit);
        }
        const toolCall = pendingPlanToolCalls[0];
        if (!toolCall) break;
        await processPlanToolCall(connection, turn, toolCall, pendingPlanAttemptId);
        pendingPlanToolCalls = pendingPlanToolCalls.slice(1);
        toolCallsUsed += 1;
        const persisted = await connection
          .updateTable("agent_turns")
          .set({
            budget_tool_used: toolCallsUsed,
            pending_plan_tool_calls: jsonbValue(pendingPlanToolCalls),
          })
          .where("turn_id", "=", turnId)
          .where("status", "=", "running")
          .where("generation", "=", turn.generation)
          .executeTakeFirst();
        if (persisted.numUpdatedRows !== 1n) throw new TurnSupersededError();
      }
      return undefined;
    }

    async function requestEditorTool(
      candidate: AgentModelEditorToolCall,
      modelAttemptId: string | null,
      remainingReadToolCalls?: ReadOnlyEditorToolCall[],
    ): ReturnType<TurnWorker["processTurn"]> {
      await accountRuntime();
      if (runtimeUsedMs >= turn.budget_runtime_limit_ms) {
        return pauseForBudget("runtime_ms", runtimeUsedMs, turn.budget_runtime_limit_ms);
      }
      if (toolCallsUsed >= turn.budget_tool_limit) {
        return pauseForBudget("tool_calls", toolCallsUsed, turn.budget_tool_limit);
      }
      return connection.transaction().execute(async (transaction) => {
        const current = await transaction
          .selectFrom("agent_turns")
          .select(["status", "generation"])
          .where("turn_id", "=", turnId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (current.status !== "running" || current.generation !== turn.generation) {
          throw new TurnSupersededError();
        }
        const occurredAt = clock();
        let providerToolCall: AgentEditorToolCall;
        if (isPersistentCanvasToolName(candidate.name)) {
          const lease = await transaction
            .selectFrom("agent_write_leases")
            .select(["owner_conversation_id", "fencing_token", "expires_at"])
            .where("document_ref", "=", turn.document_ref)
            .forUpdate()
            .executeTakeFirst();
          const activeLease =
            lease?.owner_conversation_id === turn.conversation_id &&
            lease.expires_at !== null &&
            lease.expires_at.getTime() > occurredAt.getTime();
          if (!activeLease) {
            await transaction
              .updateTable("agent_turns")
              .set({
                status: "awaiting_write_lease",
                budget_tool_used: toolCallsUsed,
                budget_runtime_used_ms: runtimeUsedMs,
                runtime_started_at: null,
              })
              .where("turn_id", "=", turnId)
              .executeTakeFirstOrThrow();
            await appendAgentEvent(transaction, eventId(), {
              eventType: "turn.waiting",
              documentRef: turn.document_ref,
              conversationId: turn.conversation_id,
              turnId,
              ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
              occurredAt,
              causationId: candidate.toolCallId,
              correlationId: turnId,
              payload: { status: "awaiting_write_lease" },
            });
            return { status: "awaiting_write_lease" };
          }
          providerToolCall = parseAgentEditorToolCall({
            ...candidate,
            arguments: {
              ...candidate.arguments,
              fencingToken: Number(lease.fencing_token),
            },
          });
        } else {
          providerToolCall = parseAgentEditorToolCall(candidate);
        }
        toolCallsUsed += 1;
        const duplicate = await transaction
          .selectFrom("agent_editor_tool_calls")
          .select(["name", "arguments", "status"])
          .where("turn_id", "=", turnId)
          .where("provider_tool_call_id", "=", providerToolCall.toolCallId)
          .executeTakeFirst();
        if (duplicate) {
          if (
            duplicate.name !== providerToolCall.name ||
            !isDeepStrictEqual(duplicate.arguments, providerToolCall.arguments)
          ) {
            throw new Error("provider editor toolCallId was reused with different arguments.");
          }
          if (duplicate.status === "requested") return { status: "awaiting_tool_result" };
          if (duplicate.status === "awaiting_clarification") {
            return { status: "awaiting_clarification" };
          }
          throw new Error("The model reused a completed editor toolCallId.");
        }

        const toolCall = parseAgentEditorToolCall({
          ...providerToolCall,
          toolCallId: editorToolCallId(),
        });
        const argumentsHash = agentToolArgumentsHash(toolCall.arguments);
        await transaction
          .insertInto("agent_editor_tool_calls")
          .values({
            tool_call_id: toolCall.toolCallId,
            provider_tool_call_id: providerToolCall.toolCallId,
            turn_id: turnId,
            attempt_id: modelAttemptId,
            name: toolCall.name,
            arguments: toolCall.arguments,
            arguments_hash: argumentsHash,
            status: "requested",
            result: null,
            created_at: occurredAt,
            updated_at: occurredAt,
          })
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "awaiting_tool_result",
            budget_tool_used: toolCallsUsed,
            budget_runtime_used_ms: runtimeUsedMs,
            runtime_started_at: null,
            ...(remainingReadToolCalls
              ? {
                  pending_read_tool_calls: jsonbValue(remainingReadToolCalls),
                  pending_read_tool_attempt_id:
                    remainingReadToolCalls.length > 0 ? modelAttemptId : null,
                }
              : {}),
          })
          .where("turn_id", "=", turnId)
          .executeTakeFirstOrThrow();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "tool_call.requested",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt,
          causationId: toolCall.toolCallId,
          correlationId: turnId,
          payload: {
            summary: `请求编辑器执行 ${toolCall.name}。`,
            toolCall,
            argumentsHash,
          },
        });
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.waiting",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt,
          causationId: toolCall.toolCallId,
          correlationId: turnId,
          payload: { status: "awaiting_tool_result" },
        });
        return { status: "awaiting_tool_result" };
      });
    }

    async function processPendingReadTool(): Promise<
      Awaited<ReturnType<TurnWorker["processTurn"]>> | undefined
    > {
      const toolCall = pendingReadToolCalls[0];
      if (!toolCall) return undefined;
      const remainingReadToolCalls = pendingReadToolCalls.slice(1);
      const pendingResult = await requestEditorTool(
        toolCall,
        pendingReadToolAttemptId,
        remainingReadToolCalls,
      );
      if (pendingResult.status === "awaiting_tool_result") {
        pendingReadToolCalls = remainingReadToolCalls;
        if (pendingReadToolCalls.length === 0) pendingReadToolAttemptId = null;
      }
      return pendingResult;
    }

    const userMessageEvent = await connection
      .selectFrom("agent_events")
      .select("payload")
      .where("turn_id", "=", turnId)
      .where("event_type", "in", ["user_message.created", "steering_message.created"])
      .orderBy("cursor", "desc")
      .executeTakeFirstOrThrow();
    const recoveredAt = clock();
    await connection
      .updateTable("agent_content_blocks")
      .set({ status: "interrupted", updated_at: recoveredAt, completed_at: recoveredAt })
      .where("turn_id", "=", turnId)
      .where("status", "=", "active")
      .execute();
    let result: AgentModelResult | undefined;
    let completedAttemptId: string | undefined;
    let completedContent: { reasoning?: string; reply: string } | undefined;
    let continuationAttemptId: string | null = null;
    const recoveredPendingResult = await processPendingPlanTools();
    if (recoveredPendingResult) return recoveredPendingResult;
    const recoveredReadResult = await processPendingReadTool();
    if (recoveredReadResult) return recoveredReadResult;
    while (!result) {
      for (let attemptNumber = 1; attemptNumber <= maxModelAttempts; attemptNumber += 1) {
        await accountRuntime();
        if (runtimeUsedMs >= turn.budget_runtime_limit_ms) {
          return pauseForBudget("runtime_ms", runtimeUsedMs, turn.budget_runtime_limit_ms);
        }
        if (toolCallsUsed >= turn.budget_tool_limit) {
          return pauseForBudget("tool_calls", toolCallsUsed, turn.budget_tool_limit);
        }
        if (modelContinuationsUsed >= turn.budget_model_limit) {
          return pauseForBudget(
            "model_continuations",
            modelContinuationsUsed,
            turn.budget_model_limit,
          );
        }
        modelContinuationsUsed += 1;
        const persisted = await connection
          .updateTable("agent_turns")
          .set({ budget_model_used: modelContinuationsUsed })
          .where("turn_id", "=", turnId)
          .where("status", "=", "running")
          .where("generation", "=", turn.generation)
          .executeTakeFirst();
        if (persisted.numUpdatedRows !== 1n) throw new TurnSupersededError();
        const currentAttemptId = attemptId();
        const controller = new AbortController();
        activeControllers.set(turnId, controller);
        const accumulated = new Map<AgentModelDelta["kind"], string>();
        let deltaWrites = Promise.resolve();
        let runtimeBudgetTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          const currentUserMessage = userMessageFromPayload(userMessageEvent.payload);
          const context = await loadModelContextProjection(
            connection,
            {
              turnId,
              documentRef: turn.document_ref,
              conversationId: turn.conversation_id,
              currentUserMessage,
            },
            { ...options.modelContext, clock },
          );
          const remainingRuntimeMs = turn.budget_runtime_limit_ms - runtimeUsedMs;
          const runtimeBudgetExceeded = new Promise<never>((_resolve, reject) => {
            runtimeBudgetTimer = setTimeout(() => {
              const error = new RuntimeBudgetExceededError(
                "The Agent turn exhausted its runtime budget.",
              );
              controller.abort(error);
              reject(error);
            }, remainingRuntimeMs);
          });
          const attemptResult = await Promise.race([
            model.generate(
              {
                attemptId: currentAttemptId,
                turnId,
                documentRef: turn.document_ref,
                conversationId: turn.conversation_id,
                userMessage: currentUserMessage,
                toolResults,
                thinkingSettings: {
                  thinkingMode: turn.thinking_mode,
                  reasoningEffort: turn.reasoning_effort,
                },
                context,
                signal: controller.signal,
              },
              {
                emit: (delta) => {
                  deltaWrites = deltaWrites.then(() =>
                    appendContentDelta(
                      connection,
                      turn,
                      turn.generation,
                      currentAttemptId,
                      accumulated,
                      delta,
                    ),
                  );
                  return deltaWrites;
                },
              },
            ),
            runtimeBudgetExceeded,
          ]);
          await deltaWrites;
          await accountRuntime();
          if (attemptResult.status === "completed") {
            const streamedReasoning = accumulated.get("reasoning");
            const streamedReply = accumulated.get("assistant");
            if (
              (streamedReasoning !== undefined && streamedReasoning !== attemptResult.reasoning) ||
              (streamedReply !== undefined && streamedReply !== attemptResult.reply)
            ) {
              throw new Error("The completed model content differs from its streamed content.");
            }
            result = attemptResult;
            completedAttemptId = currentAttemptId;
            completedContent = {
              ...(attemptResult.reasoning !== undefined
                ? { reasoning: attemptResult.reasoning }
                : {}),
              reply: attemptResult.reply,
            };
          } else {
            result = attemptResult;
            if (attemptResult.status === "continue") continuationAttemptId = currentAttemptId;
            await interruptAttempt(connection, turnId, currentAttemptId);
          }
          break;
        } catch (error) {
          await deltaWrites.catch(() => undefined);
          await accountRuntime();
          await interruptAttempt(connection, turnId, currentAttemptId);
          const current = await connection
            .selectFrom("agent_turns")
            .select(["status", "generation"])
            .where("turn_id", "=", turnId)
            .executeTakeFirstOrThrow();
          if (current.status === "stopped") return { status: "stopped" };
          if (current.generation !== turn.generation || error instanceof TurnSupersededError) {
            return { status: "superseded" };
          }
          if (error instanceof RuntimeBudgetExceededError) {
            runtimeUsedMs = Math.max(runtimeUsedMs, turn.budget_runtime_limit_ms);
            return pauseForBudget("runtime_ms", runtimeUsedMs, turn.budget_runtime_limit_ms);
          }
          const modelError =
            error instanceof AgentModelError
              ? error
              : new AgentModelError("model_error", "The model could not generate a reply.", true);
          const retryDelay = modelRetryDelay(modelError, attemptNumber, {
            baseDelayMs: modelRetryBaseDelayMs,
            maxDelayMs: modelRetryMaxDelayMs,
          });
          if (retryDelay === null || attemptNumber === maxModelAttempts) {
            result = {
              status: "failed",
              error: {
                code: modelError.code,
                message: modelError.message,
              },
            };
            break;
          }
          if (retryDelay > 0) await sleep(retryDelay);
        } finally {
          if (runtimeBudgetTimer) clearTimeout(runtimeBudgetTimer);
          if (activeControllers.get(turnId) === controller) activeControllers.delete(turnId);
        }
      }
      if (!result) throw new Error("The model attempt limit must be at least one.");
      if (result.status === "continue") {
        const planToolCalls = result.toolCalls.filter(isPlanToolCall);
        const editorToolCalls = result.toolCalls.filter(
          (toolCall): toolCall is AgentModelEditorToolCall => !isPlanToolCall(toolCall),
        );
        const executableEditorToolCalls = editorToolCalls.every(isReadOnlyModelEditorToolCall)
          ? editorToolCalls
          : editorToolCalls.slice(0, 1);
        pendingPlanToolCalls = planToolCalls;
        pendingPlanAttemptId = continuationAttemptId;
        pendingReadToolCalls = executableEditorToolCalls.filter(isReadOnlyModelEditorToolCall);
        pendingReadToolAttemptId = pendingReadToolCalls.length > 0 ? continuationAttemptId : null;
        const persisted = await connection
          .updateTable("agent_turns")
          .set({
            pending_plan_tool_calls: jsonbValue(pendingPlanToolCalls),
            pending_read_tool_calls: jsonbValue(pendingReadToolCalls),
            pending_read_tool_attempt_id: pendingReadToolAttemptId,
          })
          .where("turn_id", "=", turnId)
          .where("status", "=", "running")
          .where("generation", "=", turn.generation)
          .executeTakeFirst();
        if (persisted.numUpdatedRows !== 1n) throw new TurnSupersededError();
        result = undefined;
        const pendingResult = await processPendingPlanTools();
        if (pendingResult) return pendingResult;
        const pendingReadResult = await processPendingReadTool();
        if (pendingReadResult) return pendingReadResult;
        const editorToolCall = executableEditorToolCalls[0];
        if (editorToolCall && !isReadOnlyModelEditorToolCall(editorToolCall)) {
          if (reuseCommittedEffect(editorToolCall)) continue;
          return requestEditorTool(editorToolCall, continuationAttemptId);
        }
      }
    }

    await accountRuntime();
    return connection.transaction().execute(async (transaction) => {
      const current = await transaction
        .selectFrom("agent_turns")
        .select(["status", "generation"])
        .where("turn_id", "=", turnId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (current.status === "stopped") return { status: "stopped" };
      if (isTerminal(current.status)) return { status: "already_terminal" };
      if (current.generation !== turn.generation) {
        if (completedAttemptId) await interruptAttempt(transaction, turnId, completedAttemptId);
        return { status: "superseded" };
      }

      const occurredAt = clock();
      if (result.status === "failed") {
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "failed",
            budget_runtime_used_ms: runtimeUsedMs,
            runtime_started_at: null,
            terminal_at: occurredAt,
          })
          .where("turn_id", "=", turnId)
          .executeTakeFirstOrThrow();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.failed",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt,
          causationId: turnId,
          correlationId: turnId,
          payload: { status: "failed", error: result.error },
        });
        return { status: "failed" };
      }

      if (!completedAttemptId) throw new Error("A completed model result requires an attemptId.");
      if (!completedContent) throw new Error("A completed model result requires content.");
      await transaction
        .updateTable("agent_content_blocks")
        .set({ status: "interrupted", updated_at: occurredAt, completed_at: occurredAt })
        .where("attempt_id", "=", completedAttemptId)
        .where("status", "=", "active")
        .execute();

      const saveCompletedBlock = async (
        kind: AgentModelDelta["kind"],
        text: string,
      ): Promise<void> => {
        await transaction
          .insertInto("agent_content_blocks")
          .values({
            block_id: `${turnId}:${kind}`,
            attempt_id: completedAttemptId,
            document_ref: turn.document_ref,
            conversation_id: turn.conversation_id,
            turn_id: turnId,
            kind,
            status: "completed",
            text,
            created_at: occurredAt,
            updated_at: occurredAt,
            completed_at: occurredAt,
          })
          .onConflict((conflict) =>
            conflict.columns(["block_id", "attempt_id"]).doUpdateSet({
              status: "completed",
              text,
              updated_at: occurredAt,
              completed_at: occurredAt,
            }),
          )
          .executeTakeFirstOrThrow();
      };

      if (completedContent.reasoning !== undefined) {
        await saveCompletedBlock("reasoning", completedContent.reasoning);
        await appendAgentEvent(transaction, eventId(), {
          eventType: "content_block.completed",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
          occurredAt,
          causationId: turnId,
          correlationId: turnId,
          payload: {
            blockId: `${turnId}:reasoning`,
            attemptId: completedAttemptId,
            kind: "reasoning",
            text: completedContent.reasoning,
          },
        });
      }
      await saveCompletedBlock("assistant", completedContent.reply);
      await appendAgentEvent(transaction, eventId(), {
        eventType: "content_block.completed",
        documentRef: turn.document_ref,
        conversationId: turn.conversation_id,
        turnId,
        ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
        occurredAt,
        causationId: turnId,
        correlationId: turnId,
        payload: {
          blockId: `${turnId}:assistant`,
          attemptId: completedAttemptId,
          kind: "assistant",
          text: completedContent.reply,
        },
      });
      await transaction
        .updateTable("agent_turns")
        .set({
          status: "completed",
          budget_runtime_used_ms: runtimeUsedMs,
          runtime_started_at: null,
          terminal_at: occurredAt,
        })
        .where("turn_id", "=", turnId)
        .executeTakeFirstOrThrow();
      if (turn.batch_id) {
        await transaction
          .updateTable("agent_execution_batches")
          .set({ status: "completed", updated_at: occurredAt })
          .where("batch_id", "=", turn.batch_id)
          .executeTakeFirstOrThrow();
      }
      await appendAgentEvent(transaction, eventId(), {
        eventType: "turn.completed",
        documentRef: turn.document_ref,
        conversationId: turn.conversation_id,
        turnId,
        ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
        occurredAt,
        causationId: turnId,
        correlationId: turnId,
        payload: { status: "completed" },
      });
      return { status: "completed" };
    });
  }

  return {
    interruptTurn(turnId) {
      activeControllers.get(turnId)?.abort(new Error("Agent turn was interrupted."));
    },
    async processTurn(turnId) {
      return database.connection().execute(async (connection) => {
        await sql`select pg_advisory_lock(hashtextextended(${turnId}, 0::bigint))`.execute(
          connection,
        );
        try {
          return await processTurnLocked(connection, turnId);
        } catch (error) {
          if (!(error instanceof TurnSupersededError)) throw error;
          const current = await connection
            .selectFrom("agent_turns")
            .select("status")
            .where("turn_id", "=", turnId)
            .executeTakeFirst();
          if (!current) return { status: "already_terminal" };
          return { status: current.status === "stopped" ? "stopped" : "superseded" };
        } finally {
          await sql`select pg_advisory_unlock(hashtextextended(${turnId}, 0::bigint))`.execute(
            connection,
          );
        }
      });
    },
  };
}
