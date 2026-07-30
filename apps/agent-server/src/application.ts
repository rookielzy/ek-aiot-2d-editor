import { createHash, randomUUID } from "node:crypto";

import type { Kysely, Transaction } from "kysely";

import {
  AGENT_PROTOCOL_VERSION,
  parseAgentStreamItem,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEvent,
} from "@ek-aiot/agent-protocol";

import type { AgentDatabase } from "./database.js";
import type { AgentServerApplication } from "./server.js";

export interface AgentIdGenerator {
  eventId(): string;
  messageId(): string;
  turnId(): string;
}

export interface CreatePostgresAgentApplicationOptions {
  clock?: () => Date;
  ids?: AgentIdGenerator;
}

const defaultIds: AgentIdGenerator = {
  eventId: randomUUID,
  messageId: randomUUID,
  turnId: randomUUID,
};

const POSTGRES_CURSOR_PREFIX = "postgres:";

function encodeCursor(databaseCursor: string): string {
  return `${POSTGRES_CURSOR_PREFIX}${databaseCursor}`;
}

function decodeCursor(cursor: string): string {
  const databaseCursor = cursor.startsWith(POSTGRES_CURSOR_PREFIX)
    ? cursor.slice(POSTGRES_CURSOR_PREFIX.length)
    : "";
  if (!/^[1-9]\d*$/.test(databaseCursor)) {
    throw new Error("afterCursor is not a reference-server cursor.");
  }
  return databaseCursor;
}

function commandFingerprint(command: AgentCommand): string {
  const payload = command.commandType === "turn.start" ? { content: command.payload.content } : {};
  const canonical = JSON.stringify({
    protocolVersion: command.protocolVersion,
    commandId: command.commandId,
    commandType: command.commandType,
    documentRef: command.documentRef,
    conversationId: command.conversationId,
    payload,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function duplicateAcceptance(acceptance: AgentCommandAcceptance): AgentCommandAcceptance {
  return { ...acceptance, status: "duplicate" };
}

export function createPostgresAgentApplication(
  database: Kysely<AgentDatabase>,
  options: CreatePostgresAgentApplicationOptions = {},
): AgentServerApplication {
  const clock = options.clock ?? (() => new Date());
  const ids = options.ids ?? defaultIds;

  async function saveAcceptance(
    transaction: Transaction<AgentDatabase>,
    documentRef: string,
    commandId: string,
    acceptance: AgentCommandAcceptance,
  ): Promise<AgentCommandAcceptance> {
    await transaction
      .updateTable("agent_commands")
      .set({ acceptance })
      .where("document_ref", "=", documentRef)
      .where("command_id", "=", commandId)
      .executeTakeFirstOrThrow();
    return acceptance;
  }

  async function appendEvent(
    transaction: Transaction<AgentDatabase>,
    input: {
      eventType: AgentEvent["eventType"];
      documentRef: string;
      conversationId: string;
      turnId?: string;
      occurredAt: Date;
      causationId: string;
      correlationId: string;
      payload: Record<string, unknown>;
    },
  ): Promise<AgentEvent> {
    const eventId = ids.eventId();
    const inserted = await transaction
      .insertInto("agent_events")
      .values({
        event_id: eventId,
        event_type: input.eventType,
        document_ref: input.documentRef,
        conversation_id: input.conversationId,
        turn_id: input.turnId ?? null,
        occurred_at: input.occurredAt,
        causation_id: input.causationId,
        correlation_id: input.correlationId,
        payload: input.payload,
      })
      .returning("cursor")
      .executeTakeFirstOrThrow();

    return parseAgentStreamItem({
      streamItemType: "event",
      protocolVersion: AGENT_PROTOCOL_VERSION,
      eventId,
      cursor: encodeCursor(inserted.cursor),
      eventType: input.eventType,
      documentRef: input.documentRef,
      conversationId: input.conversationId,
      ...(input.turnId ? { turnId: input.turnId } : {}),
      occurredAt: input.occurredAt.toISOString(),
      causationId: input.causationId,
      correlationId: input.correlationId,
      payload: input.payload,
    });
  }

  async function execute(command: AgentCommand): Promise<AgentCommandAcceptance> {
    const fingerprint = commandFingerprint(command);
    const occurredAt = clock();

    return database.transaction().execute(async (transaction) => {
      const insertedCommand = await transaction
        .insertInto("agent_commands")
        .values({
          command_id: command.commandId,
          command_fingerprint: fingerprint,
          command_type: command.commandType,
          document_ref: command.documentRef,
          conversation_id: command.conversationId,
          acceptance: null,
          created_at: occurredAt,
        })
        .onConflict((conflict) => conflict.columns(["document_ref", "command_id"]).doNothing())
        .returning("command_id")
        .executeTakeFirst();

      if (!insertedCommand) {
        const existing = await transaction
          .selectFrom("agent_commands")
          .select(["command_fingerprint", "acceptance"])
          .where("document_ref", "=", command.documentRef)
          .where("command_id", "=", command.commandId)
          .executeTakeFirstOrThrow();
        if (existing.command_fingerprint !== fingerprint) {
          return {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            reason: "commandId was already used for a different command.",
          };
        }
        if (!existing.acceptance) throw new Error("Command receipt has no processing result.");
        return duplicateAcceptance(existing.acceptance);
      }

      if (command.commandType === "conversation.create") {
        const existingConversation = await transaction
          .selectFrom("agent_conversations")
          .select("conversation_id")
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirst();
        if (existingConversation) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation already exists.",
          });
        }

        await transaction
          .insertInto("agent_conversations")
          .values({
            document_ref: command.documentRef,
            conversation_id: command.conversationId,
            created_at: occurredAt,
          })
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "conversation.created",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          occurredAt,
          causationId: command.commandId,
          correlationId: command.conversationId,
          payload: {},
        });
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
        });
      }

      const conversation = await transaction
        .selectFrom("agent_conversations")
        .select("conversation_id")
        .where("document_ref", "=", command.documentRef)
        .where("conversation_id", "=", command.conversationId)
        .executeTakeFirst();
      if (!conversation) {
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "rejected",
          commandId: command.commandId,
          outcome: "rejected",
          conversationId: command.conversationId,
          reason: "Agent conversation does not exist.",
        });
      }

      const turnId = ids.turnId();
      const messageId = ids.messageId();
      await transaction
        .insertInto("agent_turns")
        .values({
          turn_id: turnId,
          document_ref: command.documentRef,
          conversation_id: command.conversationId,
          message_id: messageId,
          status: "queued",
          created_at: occurredAt,
        })
        .executeTakeFirstOrThrow();
      await appendEvent(transaction, {
        eventType: "user_message.created",
        documentRef: command.documentRef,
        conversationId: command.conversationId,
        turnId,
        occurredAt,
        causationId: command.commandId,
        correlationId: turnId,
        payload: { messageId, content: command.payload.content },
      });
      await appendEvent(transaction, {
        eventType: "turn.queued",
        documentRef: command.documentRef,
        conversationId: command.conversationId,
        turnId,
        occurredAt,
        causationId: command.commandId,
        correlationId: turnId,
        payload: { messageId, status: "queued" },
      });
      return saveAcceptance(transaction, command.documentRef, command.commandId, {
        status: "accepted",
        commandId: command.commandId,
        outcome: "accepted",
        conversationId: command.conversationId,
        turnId,
        messageId,
      });
    });
  }

  async function listEvents(documentRef: string, afterCursor?: string): Promise<AgentEvent[]> {
    let query = database
      .selectFrom("agent_events")
      .selectAll()
      .where("document_ref", "=", documentRef);
    if (afterCursor !== undefined) query = query.where("cursor", ">", decodeCursor(afterCursor));
    const rows = await query.orderBy("cursor", "asc").execute();

    return rows.map((row) =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: AGENT_PROTOCOL_VERSION,
        eventId: row.event_id,
        cursor: encodeCursor(row.cursor),
        eventType: row.event_type,
        documentRef: row.document_ref,
        conversationId: row.conversation_id,
        ...(row.turn_id ? { turnId: row.turn_id } : {}),
        occurredAt: row.occurred_at.toISOString(),
        causationId: row.causation_id,
        correlationId: row.correlation_id,
        payload: row.payload,
      }),
    );
  }

  return { execute, listEvents };
}
