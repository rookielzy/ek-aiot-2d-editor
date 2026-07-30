import { randomUUID } from "node:crypto";

import { sql, type Kysely } from "kysely";

import { appendAgentEvent } from "./application.js";
import type { AgentDatabase, AgentTurnsTable } from "./database.js";

export interface AgentModelInput {
  turnId: string;
  documentRef: string;
  conversationId: string;
  userMessage: string;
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
  generate(input: AgentModelInput): Promise<AgentModelResult>;
}

type ScriptedModelStep =
  | AgentModelResult
  | ((input: AgentModelInput) => AgentModelResult | Promise<AgentModelResult>);

export interface TurnWorker {
  processTurn(
    turnId: string,
  ): Promise<{ status: "completed" | "failed" | "already_terminal" | "busy" }>;
}

export interface CreateTurnWorkerOptions {
  clock?: () => Date;
  eventId?: () => string;
}

export function createFakeAgentModel(
  generate: (input: AgentModelInput) => AgentModelResult | Promise<AgentModelResult>,
): AgentModel {
  return { generate: async (input) => generate(input) };
}

export function createScriptedAgentModel(script: readonly ScriptedModelStep[]): AgentModel {
  let nextStep = 0;
  return createFakeAgentModel(async (input) => {
    const step = script[nextStep];
    if (!step) throw new Error("The scripted Agent model has no result for this invocation.");
    nextStep += 1;
    return typeof step === "function" ? step(input) : step;
  });
}

function userMessageFromPayload(payload: Record<string, unknown>): string {
  const content = payload.content;
  if (typeof content !== "string") {
    throw new Error("The persisted turn has no valid user message content.");
  }
  return content;
}

function isTerminal(status: AgentTurnsTable["status"]): status is "completed" | "failed" {
  return status === "completed" || status === "failed";
}

export function createTurnWorker(
  database: Kysely<AgentDatabase>,
  model: AgentModel,
  options: CreateTurnWorkerOptions = {},
): TurnWorker {
  const clock = options.clock ?? (() => new Date());
  const eventId = options.eventId ?? randomUUID;

  async function processTurnLocked(
    connection: Kysely<AgentDatabase>,
    turnId: string,
  ): ReturnType<TurnWorker["processTurn"]> {
    let turn = await connection
      .selectFrom("agent_turns")
      .selectAll()
      .where("turn_id", "=", turnId)
      .executeTakeFirstOrThrow();
    if (isTerminal(turn.status)) return { status: "already_terminal" };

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
      .where("event_type", "=", "user_message.created")
      .orderBy("cursor", "asc")
      .executeTakeFirstOrThrow();
    let result: AgentModelResult;
    try {
      result = await model.generate({
        turnId,
        documentRef: turn.document_ref,
        conversationId: turn.conversation_id,
        userMessage: userMessageFromPayload(userMessageEvent.payload),
      });
    } catch {
      result = {
        status: "failed",
        error: {
          code: "model_error",
          message: "The model could not generate a reply.",
        },
      };
    }

    return connection.transaction().execute(async (transaction) => {
      const current = await transaction
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turnId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (isTerminal(current.status)) return { status: "already_terminal" };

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

      if (result.reasoning !== undefined) {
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
            kind: "reasoning",
            text: result.reasoning,
          },
        });
      }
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
          kind: "assistant",
          text: result.reply,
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
    async processTurn(turnId) {
      return database.connection().execute(async (connection) => {
        const lock = await sql<{ acquired: boolean }>`
          select pg_try_advisory_lock(hashtextextended(${turnId}, 0::bigint)) as acquired
        `.execute(connection);
        if (!lock.rows[0]?.acquired) return { status: "busy" };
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
