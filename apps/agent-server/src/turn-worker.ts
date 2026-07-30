import { randomUUID } from "node:crypto";

import { sql, type Kysely, type Selectable } from "kysely";

import { appendAgentEvent } from "./application.js";
import type { AgentDatabase, AgentTurnsTable } from "./database.js";

export interface AgentModelInput {
  attemptId: string;
  turnId: string;
  documentRef: string;
  conversationId: string;
  userMessage: string;
  signal: AbortSignal;
}

export interface AgentModelDelta {
  kind: "reasoning" | "assistant";
  text: string;
}

export interface AgentModelStream {
  emit(delta: AgentModelDelta): Promise<void>;
}

export type AgentModelResult =
  | {
      status: "completed";
      reasoning?: string;
      reply: string;
    }
  | {
      status: "failed";
      error: {
        code: string;
        message: string;
      };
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
    status: "completed" | "failed" | "stopped" | "superseded" | "already_terminal";
  }>;
  interruptTurn(turnId: string): void;
}

export interface CreateTurnWorkerOptions {
  clock?: () => Date;
  eventId?: () => string;
  attemptId?: () => string;
  maxModelAttempts?: number;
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

function isTerminal(
  status: AgentTurnsTable["status"],
): status is "completed" | "stopped" | "failed" {
  return status === "completed" || status === "stopped" || status === "failed";
}

class TurnSupersededError extends Error {}

export function createTurnWorker(
  database: Kysely<AgentDatabase>,
  model: AgentModel,
  options: CreateTurnWorkerOptions = {},
): TurnWorker {
  const clock = options.clock ?? (() => new Date());
  const eventId = options.eventId ?? randomUUID;
  const attemptId = options.attemptId ?? randomUUID;
  const maxModelAttempts = options.maxModelAttempts ?? 2;
  const activeControllers = new Map<string, AbortController>();
  if (!Number.isInteger(maxModelAttempts) || maxModelAttempts < 1) {
    throw new Error("maxModelAttempts must be a positive integer.");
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
    let turn = await connection
      .selectFrom("agent_turns")
      .selectAll()
      .where("turn_id", "=", turnId)
      .executeTakeFirstOrThrow();
    if (isTerminal(turn.status)) {
      return { status: turn.status === "stopped" ? "stopped" : "already_terminal" };
    }

    if (turn.status === "queued") {
      const occurredAt = clock();
      await connection.transaction().execute(async (transaction) => {
        await transaction
          .updateTable("agent_turns")
          .set({ status: "running" })
          .where("turn_id", "=", turnId)
          .where("status", "=", "queued")
          .executeTakeFirstOrThrow();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.started",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
          occurredAt,
          causationId: turnId,
          correlationId: turnId,
          payload: { status: "running" },
        });
      });
      turn = { ...turn, status: "running" };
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
    for (let attemptNumber = 1; attemptNumber <= maxModelAttempts; attemptNumber += 1) {
      const currentAttemptId = attemptId();
      const controller = new AbortController();
      activeControllers.set(turnId, controller);
      const accumulated = new Map<AgentModelDelta["kind"], string>();
      let deltaWrites = Promise.resolve();
      try {
        const attemptResult = await model.generate(
          {
            attemptId: currentAttemptId,
            turnId,
            documentRef: turn.document_ref,
            conversationId: turn.conversation_id,
            userMessage: userMessageFromPayload(userMessageEvent.payload),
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
        );
        await deltaWrites;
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
          await interruptAttempt(connection, turnId, currentAttemptId);
        }
        break;
      } catch (error) {
        await deltaWrites.catch(() => undefined);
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
        if (attemptNumber === maxModelAttempts) {
          result = {
            status: "failed",
            error: {
              code: "model_error",
              message: "The model could not generate a reply.",
            },
          };
        }
      } finally {
        if (activeControllers.get(turnId) === controller) activeControllers.delete(turnId);
      }
    }
    if (!result) throw new Error("The model attempt limit must be at least one.");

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
          .set({ status: "failed" })
          .where("turn_id", "=", turnId)
          .executeTakeFirstOrThrow();
        await appendAgentEvent(transaction, eventId(), {
          eventType: "turn.failed",
          documentRef: turn.document_ref,
          conversationId: turn.conversation_id,
          turnId,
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
        .set({ status: "completed" })
        .where("turn_id", "=", turnId)
        .executeTakeFirstOrThrow();
      await appendAgentEvent(transaction, eventId(), {
        eventType: "turn.completed",
        documentRef: turn.document_ref,
        conversationId: turn.conversation_id,
        turnId,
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
        } finally {
          await sql`select pg_advisory_unlock(hashtextextended(${turnId}, 0::bigint))`.execute(
            connection,
          );
        }
      });
    },
  };
}
