import { createUuid } from "@ek-aiot/uuid";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { sql, type Kysely, type Transaction } from "kysely";

import {
  AGENT_PROTOCOL_VERSION,
  agentToolAffectedObjectCount,
  isPersistentCanvasToolCall,
  isPersistentCanvasToolName,
  parseAgentEvent,
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  persistentCanvasToolTargetIds,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentConversationSettings,
  type AgentEvent,
  type ActiveContentBlock,
  type AgentAutonomyBudget,
  type ActionProposal,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type AgentExecutionReceipt,
  type AgentPlanToolCall,
  type AgentWriteLease,
  type ReadOnlyEditorToolCall,
  DEFAULT_MODEL_CONTINUATIONS,
  DEFAULT_RUNTIME_MS,
  DEFAULT_TOOL_CALLS,
} from "@ek-aiot/agent-protocol";

import { jsonbValue, type AgentDatabase } from "./database.js";
import {
  AgentDocumentAccessDeniedError,
  isAgentPrincipal,
  type AgentPrincipal,
} from "./authorization.js";
import type { AgentServerApplication } from "./server.js";
import type { TurnWakeupPublisher } from "./turn-wakeup-queue.js";
import { agentToolArgumentsHash } from "./tool-identity.js";

export interface AgentIdGenerator {
  eventId(): string;
  messageId(): string;
  turnId(): string;
}

export interface CreatePostgresAgentApplicationOptions {
  clock?: () => Date;
  ids?: AgentIdGenerator;
  turnWakeupPublisher: TurnWakeupPublisher;
  turnInterrupter?: {
    interruptTurn(turnId: string): void;
  };
  budgetLimits?: Partial<AgentAutonomyBudget>;
  writeLeaseDurationMs?: number;
  defaultPrincipal?: AgentPrincipal;
  protocolVersion?: 1 | 2;
  conversationSettings?: Readonly<AgentConversationSettings>;
}

export interface PostgresAgentApplication extends AgentServerApplication {
  execute(command: AgentCommand, principal?: AgentPrincipal): Promise<AgentCommandAcceptance>;
  listEvents(
    documentRef: string,
    afterCursor?: string,
    principal?: AgentPrincipal,
  ): Promise<AgentEvent[]>;
  listActiveContent(documentRef: string, principal?: AgentPrincipal): Promise<ActiveContentBlock[]>;
}

const defaultIds: AgentIdGenerator = {
  eventId: createUuid,
  messageId: createUuid,
  turnId: createUuid,
};

const POSTGRES_CURSOR_PREFIX = "postgres:";
const DEFAULT_WRITE_LEASE_DURATION_MS = 30_000;
const ACTIVE_TURN_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
  "awaiting_clarification",
  "awaiting_tool_result",
  "awaiting_write_lease",
  "awaiting_continue",
  "interrupted",
] as const;

const INTERRUPTIBLE_TURN_STATUSES = ACTIVE_TURN_STATUSES.filter(
  (status): status is Exclude<(typeof ACTIVE_TURN_STATUSES)[number], "interrupted"> =>
    status !== "interrupted",
);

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
  const canonical = JSON.stringify({
    protocolVersion: command.protocolVersion,
    commandId: command.commandId,
    commandType: command.commandType,
    documentRef: command.documentRef,
    conversationId: command.conversationId,
    payload: command.payload,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function generatedConversationTitle(content: string): string {
  const normalized = content.trim().replace(/\s+/g, " ");
  return Array.from(normalized).slice(0, 40).join("") || "新会话";
}

function duplicateAcceptance(acceptance: AgentCommandAcceptance): AgentCommandAcceptance {
  return { ...acceptance, status: "duplicate" };
}

function clarificationCandidates(result: AgentEditorToolResult): Array<{
  candidateId: string;
  targetId: string;
  label: string;
  portId?: string;
}> {
  return "candidates" in result.data ? result.data.candidates : [];
}

function resultDocumentRevision(result: AgentEditorToolResult): number {
  return result.data.documentRevision;
}

function resultError(result: AgentEditorToolResult): { code: string; message: string } {
  if ("error" in result.data) return result.data.error;
  return { code: result.status, message: result.summary || "Editor tool execution failed." };
}

function proposalMatchesToolCall(proposal: ActionProposal, toolCall: AgentEditorToolCall): boolean {
  if (!isPersistentCanvasToolCall(toolCall)) return false;
  const affectedObjectCount = agentToolAffectedObjectCount(toolCall);
  const documentFraction =
    proposal.impact.documentObjectCount > 0
      ? Math.min(1, affectedObjectCount / proposal.impact.documentObjectCount)
      : 0;
  return (
    proposal.toolCallId === toolCall.toolCallId &&
    proposal.toolName === toolCall.name &&
    proposal.documentRevision === toolCall.arguments.expectedRevision &&
    isDeepStrictEqual(proposal.arguments, toolCall.arguments) &&
    isDeepStrictEqual(proposal.targetIds, persistentCanvasToolTargetIds(toolCall)) &&
    proposal.impact.affectedObjectCount === affectedObjectCount &&
    Math.abs(proposal.impact.documentFraction - documentFraction) < Number.EPSILON
  );
}

function persistedReceiptMatches(
  row: {
    document_ref: string;
    tool_call_id: string;
    turn_id: string;
    batch_id: string;
    fencing_token: string;
    arguments_hash: string;
    expected_revision: number;
    before_revision: number;
    after_revision: number;
    result: AgentEditorToolResult;
    commit_id: string;
    commit_revision: number;
  },
  receipt: AgentExecutionReceipt,
  turnId: string,
): boolean {
  return (
    row.document_ref === receipt.documentRef &&
    row.tool_call_id === receipt.toolCallId &&
    row.turn_id === turnId &&
    row.batch_id === receipt.batchId &&
    Number(row.fencing_token) === receipt.fencingToken &&
    row.arguments_hash === receipt.argumentsHash &&
    row.expected_revision === receipt.expectedRevision &&
    row.before_revision === receipt.beforeRevision &&
    row.after_revision === receipt.afterRevision &&
    isDeepStrictEqual(row.result, receipt.result) &&
    row.commit_id === receipt.commit.commitId &&
    row.commit_revision === receipt.commit.revision
  );
}

function writeLeaseSnapshot(row: {
  owner_id: string | null;
  fencing_token: string;
  expires_at: Date | null;
  renewed_at: Date | null;
}): AgentWriteLease | undefined {
  if (!row.owner_id || !row.expires_at || !row.renewed_at) return undefined;
  const fencingToken = Number(row.fencing_token);
  if (!Number.isSafeInteger(fencingToken) || fencingToken < 1) {
    throw new Error("Write execution lease fencing token is outside the protocol range.");
  }
  return {
    ownerId: row.owner_id,
    fencingToken,
    renewedAt: row.renewed_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
  };
}

export async function appendAgentEvent(
  transaction: Transaction<AgentDatabase>,
  eventId: string,
  input: {
    eventType: AgentEvent["eventType"];
    documentRef: string;
    conversationId: string;
    turnId?: string;
    batchId?: string;
    occurredAt: Date;
    causationId: string;
    correlationId: string;
    payload: Record<string, unknown>;
  },
  protocolVersion: 1 | 2 = AGENT_PROTOCOL_VERSION,
): Promise<AgentEvent> {
  const inserted = await transaction
    .insertInto("agent_events")
    .values({
      event_id: eventId,
      event_type: input.eventType,
      document_ref: input.documentRef,
      conversation_id: input.conversationId,
      turn_id: input.turnId ?? null,
      batch_id: input.batchId ?? null,
      occurred_at: input.occurredAt,
      causation_id: input.causationId,
      correlation_id: input.correlationId,
      payload: input.payload,
    })
    .returning("cursor")
    .executeTakeFirstOrThrow();

  return parseAgentEvent({
    streamItemType: "event",
    protocolVersion,
    eventId,
    cursor: encodeCursor(inserted.cursor),
    eventType: input.eventType,
    documentRef: input.documentRef,
    conversationId: input.conversationId,
    ...(input.turnId ? { turnId: input.turnId } : {}),
    ...(input.batchId ? { batchId: input.batchId } : {}),
    occurredAt: input.occurredAt.toISOString(),
    causationId: input.causationId,
    correlationId: input.correlationId,
    payload: input.payload,
  });
}

export function createPostgresAgentApplication(
  database: Kysely<AgentDatabase>,
  options: CreatePostgresAgentApplicationOptions,
): PostgresAgentApplication {
  const clock = options.clock ?? (() => new Date());
  const ids = options.ids ?? defaultIds;
  const protocolVersion = options.protocolVersion ?? AGENT_PROTOCOL_VERSION;
  const writeLeaseDurationMs = options.writeLeaseDurationMs ?? DEFAULT_WRITE_LEASE_DURATION_MS;
  if (!Number.isSafeInteger(writeLeaseDurationMs) || writeLeaseDurationMs < 1) {
    throw new Error("writeLeaseDurationMs must be a positive safe integer.");
  }
  const budgetLimits: AgentAutonomyBudget = {
    modelContinuations: options.budgetLimits?.modelContinuations ?? DEFAULT_MODEL_CONTINUATIONS,
    toolCalls: options.budgetLimits?.toolCalls ?? DEFAULT_TOOL_CALLS,
    runtimeMs: options.budgetLimits?.runtimeMs ?? DEFAULT_RUNTIME_MS,
  };
  const protocolBudgetLimits: AgentAutonomyBudget = {
    modelContinuations: DEFAULT_MODEL_CONTINUATIONS,
    toolCalls: DEFAULT_TOOL_CALLS,
    runtimeMs: DEFAULT_RUNTIME_MS,
  };
  for (const key of Object.keys(budgetLimits) as (keyof AgentAutonomyBudget)[]) {
    if (
      !Number.isInteger(budgetLimits[key]) ||
      budgetLimits[key] < 1 ||
      budgetLimits[key] > protocolBudgetLimits[key]
    ) {
      throw new Error(`budgetLimits.${key} must be a positive integer within protocol limits.`);
    }
  }
  for (const key of ["modelContinuations", "toolCalls"] as const) {
    const value = options.conversationSettings?.[key];
    if (
      value !== undefined &&
      (!Number.isSafeInteger(value) || value < 1 || value > budgetLimits[key])
    ) {
      throw new Error(
        `conversationSettings.${key} must be a positive integer within server limits.`,
      );
    }
  }
  const conversationSettings = {
    thinkingMode: options.conversationSettings?.thinkingMode ?? "enabled",
    reasoningEffort: options.conversationSettings?.reasoningEffort ?? "high",
    modelContinuations: Math.min(
      options.conversationSettings?.modelContinuations ?? budgetLimits.modelContinuations,
      budgetLimits.modelContinuations,
    ),
    toolCalls: Math.min(
      options.conversationSettings?.toolCalls ?? budgetLimits.toolCalls,
      budgetLimits.toolCalls,
    ),
  } as const;
  const protocolConversationSettings = {
    thinkingMode: conversationSettings.thinkingMode,
    reasoningEffort: conversationSettings.reasoningEffort,
    ...(options.conversationSettings?.modelContinuations === undefined
      ? {}
      : { modelContinuations: conversationSettings.modelContinuations }),
    ...(options.conversationSettings?.toolCalls === undefined
      ? {}
      : { toolCalls: conversationSettings.toolCalls }),
  } as const;

  const requestPrincipal = (principal?: AgentPrincipal): AgentPrincipal => {
    const resolvedPrincipal = principal ?? options.defaultPrincipal;
    if (!isAgentPrincipal(resolvedPrincipal)) throw new Error("Agent principal is required.");
    return resolvedPrincipal;
  };

  const claimDocument = async (
    transaction: Transaction<AgentDatabase>,
    principal: AgentPrincipal,
    documentRef: string,
    claimedAt: Date,
  ): Promise<void> => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${documentRef}, 1::bigint))`.execute(
      transaction,
    );
    const inserted = await transaction
      .insertInto("agent_document_principals")
      .values({
        document_ref: documentRef,
        principal_id: principal.id,
        claimed_at: claimedAt,
      })
      .onConflict((conflict) => conflict.column("document_ref").doNothing())
      .returning("principal_id")
      .executeTakeFirst();
    if (inserted) return;

    const owner = await transaction
      .selectFrom("agent_document_principals")
      .select("principal_id")
      .where("document_ref", "=", documentRef)
      .executeTakeFirst();
    if (owner?.principal_id !== principal.id) throw new AgentDocumentAccessDeniedError();
  };

  const assertDocumentOwner = async (
    principal: AgentPrincipal,
    documentRef: string,
  ): Promise<void> => {
    const owner = await database
      .selectFrom("agent_document_principals")
      .select("principal_id")
      .where("document_ref", "=", documentRef)
      .executeTakeFirst();
    if (owner?.principal_id !== principal.id) throw new AgentDocumentAccessDeniedError();
  };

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
      batchId?: string;
      occurredAt: Date;
      causationId: string;
      correlationId: string;
      payload: Record<string, unknown>;
    },
  ): Promise<AgentEvent> {
    return appendAgentEvent(transaction, ids.eventId(), input, protocolVersion);
  }

  async function execute(
    command: AgentCommand,
    principal?: AgentPrincipal,
  ): Promise<AgentCommandAcceptance> {
    const authorizationPrincipal = requestPrincipal(principal);
    const fingerprint = commandFingerprint(command);
    const occurredAt = clock();
    const interruptedTurnIds: string[] = [];

    const processCommand = async (
      transaction: Transaction<AgentDatabase>,
    ): Promise<AgentCommandAcceptance> => {
      await claimDocument(transaction, authorizationPrincipal, command.documentRef, occurredAt);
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
          .select(["conversation_id", "state"])
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirst();
        if (existingConversation) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason:
              existingConversation.state === "deleted"
                ? "Agent conversation tombstone already exists."
                : "Agent conversation already exists.",
          });
        }

        await transaction
          .insertInto("agent_conversations")
          .values({
            document_ref: command.documentRef,
            conversation_id: command.conversationId,
            title: "新会话",
            title_source: "placeholder",
            state: "active",
            thinking_mode: conversationSettings.thinkingMode,
            reasoning_effort: conversationSettings.reasoningEffort,
            budget_model_limit: conversationSettings.modelContinuations,
            budget_tool_limit: conversationSettings.toolCalls,
            last_used_at: occurredAt,
            created_at: occurredAt,
            updated_at: occurredAt,
            deleted_at: null,
          })
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "conversation.created",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          occurredAt,
          causationId: command.commandId,
          correlationId: command.conversationId,
          payload: {
            title: "新会话",
            ...(protocolVersion === 2 ? { settings: protocolConversationSettings } : {}),
          },
        });
        await appendEvent(transaction, {
          eventType: "conversation.selected",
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
        .select([
          "conversation_id",
          "state",
          "title_source",
          "thinking_mode",
          "reasoning_effort",
          "budget_model_limit",
          "budget_tool_limit",
        ])
        .where("document_ref", "=", command.documentRef)
        .where("conversation_id", "=", command.conversationId)
        .forUpdate()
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

      if (conversation.state === "deleted") {
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "rejected",
          commandId: command.commandId,
          outcome: "rejected",
          conversationId: command.conversationId,
          reason: "Agent conversation was deleted.",
        });
      }

      const acceptManagementCommand = async (
        eventType: Extract<
          AgentEvent["eventType"],
          | "conversation.selected"
          | "conversation.title_updated"
          | "conversation.archived"
          | "conversation.restored"
          | "conversation.deleted"
        >,
        payload: { title?: string } = {},
      ): Promise<AgentCommandAcceptance> => {
        await appendEvent(transaction, {
          eventType,
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          occurredAt,
          causationId: command.commandId,
          correlationId: command.conversationId,
          payload,
        });
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
        });
      };

      if (command.commandType === "conversation.settings.update") {
        if (conversation.state !== "active") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation is archived.",
          });
        }
        const activeTurn = await transaction
          .selectFrom("agent_turns")
          .select("turn_id")
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .where("status", "in", ACTIVE_TURN_STATUSES)
          .executeTakeFirst();
        if (activeTurn) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: activeTurn.turn_id,
            reason: "Agent conversation has an active turn.",
          });
        }
        const modelContinuations =
          command.payload.modelContinuations ?? conversation.budget_model_limit;
        const toolCalls = command.payload.toolCalls ?? conversation.budget_tool_limit;
        if (
          !Number.isSafeInteger(modelContinuations) ||
          !Number.isSafeInteger(toolCalls) ||
          modelContinuations < 1 ||
          toolCalls < 1
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Autonomy budget values must be positive integers.",
          });
        }
        if (
          modelContinuations > budgetLimits.modelContinuations ||
          toolCalls > budgetLimits.toolCalls
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Requested autonomy budget exceeds the server limit.",
          });
        }
        const nextSettings = {
          thinkingMode: command.payload.thinkingMode,
          reasoningEffort: command.payload.reasoningEffort,
          modelContinuations,
          toolCalls,
        } as const;
        await transaction
          .updateTable("agent_conversations")
          .set({
            thinking_mode: nextSettings.thinkingMode,
            reasoning_effort: nextSettings.reasoningEffort,
            budget_model_limit: nextSettings.modelContinuations,
            budget_tool_limit: nextSettings.toolCalls,
            updated_at: occurredAt,
          })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "conversation.settings_updated",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          occurredAt,
          causationId: command.commandId,
          correlationId: command.conversationId,
          payload: command.payload,
        });
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
        });
      }

      if (command.commandType === "conversation.select") {
        if (conversation.state !== "active") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation is archived.",
          });
        }
        await transaction
          .updateTable("agent_conversations")
          .set({ last_used_at: occurredAt, updated_at: occurredAt })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        return acceptManagementCommand("conversation.selected");
      }

      if (command.commandType === "conversation.rename") {
        const title = command.payload.title.trim();
        if (!title) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation title cannot be blank.",
          });
        }
        await transaction
          .updateTable("agent_conversations")
          .set({ title, title_source: "manual", updated_at: occurredAt })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        return acceptManagementCommand("conversation.title_updated", { title });
      }

      if (command.commandType === "conversation.archive") {
        if (conversation.state !== "active") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation is already archived.",
          });
        }
        await transaction
          .updateTable("agent_conversations")
          .set({ state: "archived", updated_at: occurredAt })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        return acceptManagementCommand("conversation.archived");
      }

      if (command.commandType === "conversation.restore") {
        if (conversation.state !== "archived") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation is not archived.",
          });
        }
        await transaction
          .updateTable("agent_conversations")
          .set({ state: "active", updated_at: occurredAt })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        return acceptManagementCommand("conversation.restored");
      }

      if (command.commandType === "conversation.delete") {
        const activeTurn = await transaction
          .selectFrom("agent_turns")
          .select("turn_id")
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .where("status", "in", ACTIVE_TURN_STATUSES)
          .executeTakeFirst();
        if (activeTurn) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent conversation has an active turn.",
          });
        }
        await transaction
          .deleteFrom("agent_turns")
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .execute();
        await transaction
          .deleteFrom("agent_events")
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .execute();
        await transaction
          .updateTable("agent_conversations")
          .set({
            title: null,
            state: "deleted",
            updated_at: occurredAt,
            deleted_at: occurredAt,
          })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        return acceptManagementCommand("conversation.deleted");
      }

      if (conversation.state !== "active") {
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "rejected",
          commandId: command.commandId,
          outcome: "rejected",
          conversationId: command.conversationId,
          reason: "Agent conversation is archived.",
        });
      }

      if (
        command.commandType === "write_lease.acquire" ||
        command.commandType === "write_lease.renew" ||
        command.commandType === "write_lease.release" ||
        command.commandType === "write_lease.takeover"
      ) {
        await transaction
          .insertInto("agent_write_leases")
          .values({
            document_ref: command.documentRef,
            owner_id: null,
            owner_conversation_id: null,
            fencing_token: 0,
            expires_at: null,
            renewed_at: null,
            updated_at: occurredAt,
          })
          .onConflict((conflict) => conflict.column("document_ref").doNothing())
          .executeTakeFirst();
        const leaseRow = await transaction
          .selectFrom("agent_write_leases")
          .selectAll()
          .where("document_ref", "=", command.documentRef)
          .forUpdate()
          .executeTakeFirstOrThrow();
        const currentLease = writeLeaseSnapshot(leaseRow);
        const currentLeaseIsActive =
          currentLease !== undefined &&
          new Date(currentLease.expiresAt).getTime() > occurredAt.getTime();

        const rejectLeaseCommand = (reason: string): Promise<AgentCommandAcceptance> =>
          saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason,
            ...(currentLeaseIsActive && currentLease ? { writeLease: currentLease } : {}),
          });

        const appendLeaseEvent = (
          eventType: Extract<
            AgentEvent["eventType"],
            | "write_lease.acquired"
            | "write_lease.renewed"
            | "write_lease.lost"
            | "write_lease.released"
          >,
          payload: Record<string, unknown>,
        ): Promise<AgentEvent> =>
          appendEvent(transaction, {
            eventType,
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            occurredAt,
            causationId: command.commandId,
            correlationId: command.documentRef,
            payload,
          });

        const resumeWriteLeaseTurns = async (): Promise<void> => {
          const turns = await transaction
            .updateTable("agent_turns")
            .set({
              status: "queued",
              generation: sql<number>`generation + 1`,
              runtime_started_at: null,
            })
            .where("document_ref", "=", command.documentRef)
            .where("conversation_id", "=", command.conversationId)
            .where("status", "=", "awaiting_write_lease")
            .returning(["turn_id", "message_id", "batch_id"])
            .execute();
          for (const turn of turns) {
            await appendEvent(transaction, {
              eventType: "turn.queued",
              documentRef: command.documentRef,
              conversationId: command.conversationId,
              turnId: turn.turn_id,
              ...(turn.batch_id ? { batchId: turn.batch_id } : {}),
              occurredAt,
              causationId: command.commandId,
              correlationId: turn.turn_id,
              payload: { messageId: turn.message_id, status: "queued" },
            });
            await options.turnWakeupPublisher.enqueue(transaction, turn.turn_id);
          }
        };

        if (command.commandType === "write_lease.renew") {
          if (
            !currentLeaseIsActive ||
            !currentLease ||
            currentLease.ownerId !== command.payload.ownerId ||
            currentLease.fencingToken !== command.payload.fencingToken
          ) {
            return rejectLeaseCommand("The write execution lease is not owned by this editor.");
          }
          const expiresAt = new Date(occurredAt.getTime() + writeLeaseDurationMs);
          const renewedLease: AgentWriteLease = {
            ownerId: command.payload.ownerId,
            fencingToken: command.payload.fencingToken,
            renewedAt: occurredAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
          };
          await transaction
            .updateTable("agent_write_leases")
            .set({
              owner_conversation_id: command.conversationId,
              renewed_at: occurredAt,
              expires_at: expiresAt,
              updated_at: occurredAt,
            })
            .where("document_ref", "=", command.documentRef)
            .executeTakeFirstOrThrow();
          await appendLeaseEvent("write_lease.renewed", renewedLease);
          await resumeWriteLeaseTurns();
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            writeLease: renewedLease,
          });
        }

        if (command.commandType === "write_lease.release") {
          if (
            !currentLease ||
            currentLease.ownerId !== command.payload.ownerId ||
            currentLease.fencingToken !== command.payload.fencingToken
          ) {
            return rejectLeaseCommand("The write execution lease is not owned by this editor.");
          }
          await transaction
            .updateTable("agent_write_leases")
            .set({
              owner_id: null,
              owner_conversation_id: null,
              expires_at: null,
              renewed_at: null,
              updated_at: occurredAt,
            })
            .where("document_ref", "=", command.documentRef)
            .executeTakeFirstOrThrow();
          await appendLeaseEvent("write_lease.released", {
            ownerId: currentLease.ownerId,
            fencingToken: currentLease.fencingToken,
            releasedAt: occurredAt.toISOString(),
          });
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
          });
        }

        if (command.commandType === "write_lease.acquire" && currentLeaseIsActive) {
          return rejectLeaseCommand("Another editor owns the write execution lease.");
        }

        if (
          command.commandType === "write_lease.takeover" &&
          currentLeaseIsActive &&
          currentLease?.ownerId === command.payload.ownerId
        ) {
          return rejectLeaseCommand("This editor already owns the write execution lease.");
        }

        if (command.commandType === "write_lease.takeover" && currentLease) {
          const turns = leaseRow.owner_conversation_id
            ? await transaction
                .selectFrom("agent_turns")
                .selectAll()
                .where("document_ref", "=", command.documentRef)
                .where("conversation_id", "=", leaseRow.owner_conversation_id)
                .where("status", "in", ACTIVE_TURN_STATUSES)
                .forUpdate()
                .execute()
            : [];
          for (const turn of turns) {
            await transaction
              .updateTable("agent_content_blocks")
              .set({ status: "interrupted", updated_at: occurredAt, completed_at: occurredAt })
              .where("turn_id", "=", turn.turn_id)
              .where("status", "=", "active")
              .execute();
            const runtimeUsedMs =
              turn.budget_runtime_used_ms +
              (turn.runtime_started_at
                ? Math.max(0, occurredAt.getTime() - turn.runtime_started_at.getTime())
                : 0);
            await appendEvent(transaction, {
              eventType: "turn.stop_requested",
              documentRef: command.documentRef,
              conversationId: turn.conversation_id,
              turnId: turn.turn_id,
              occurredAt,
              causationId: command.commandId,
              correlationId: turn.turn_id,
              payload: { status: "stopping" },
            });
            await transaction
              .updateTable("agent_turns")
              .set({
                status: "stopped",
                generation: sql<number>`generation + 1`,
                pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
                pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
                pending_read_tool_attempt_id: null,
                budget_runtime_used_ms: runtimeUsedMs,
                runtime_started_at: null,
                terminal_at: occurredAt,
              })
              .where("turn_id", "=", turn.turn_id)
              .executeTakeFirstOrThrow();
            await appendEvent(transaction, {
              eventType: "turn.stopped",
              documentRef: command.documentRef,
              conversationId: turn.conversation_id,
              turnId: turn.turn_id,
              occurredAt,
              causationId: command.commandId,
              correlationId: turn.turn_id,
              payload: { status: "stopped" },
            });
            interruptedTurnIds.push(turn.turn_id);
          }
        }

        if (currentLease) {
          await appendLeaseEvent("write_lease.lost", {
            ownerId: currentLease.ownerId,
            fencingToken: currentLease.fencingToken,
            reason: command.commandType === "write_lease.takeover" ? "taken_over" : "expired",
            lostAt: occurredAt.toISOString(),
          });
        }
        const previousFencingToken = Number(leaseRow.fencing_token);
        if (!Number.isSafeInteger(previousFencingToken)) {
          throw new Error("Write execution lease fencing token is outside the protocol range.");
        }
        const fencingToken = previousFencingToken + 1;
        if (!Number.isSafeInteger(fencingToken)) {
          throw new Error("Write execution lease fencing token is exhausted.");
        }
        const expiresAt = new Date(occurredAt.getTime() + writeLeaseDurationMs);
        const acquiredLease: AgentWriteLease = {
          ownerId: command.payload.ownerId,
          fencingToken,
          renewedAt: occurredAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        };
        await transaction
          .updateTable("agent_write_leases")
          .set({
            owner_id: command.payload.ownerId,
            owner_conversation_id: command.conversationId,
            fencing_token: fencingToken,
            renewed_at: occurredAt,
            expires_at: expiresAt,
            updated_at: occurredAt,
          })
          .where("document_ref", "=", command.documentRef)
          .executeTakeFirstOrThrow();
        await appendLeaseEvent("write_lease.acquired", acquiredLease);
        await resumeWriteLeaseTurns();
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          writeLease: acquiredLease,
        });
      }

      if (
        command.commandType === "turn.steer" ||
        command.commandType === "turn.stop" ||
        command.commandType === "turn.stop_and_start"
      ) {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        if (
          !targetTurn ||
          !ACTIVE_TURN_STATUSES.includes(targetTurn.status as (typeof ACTIVE_TURN_STATUSES)[number])
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            reason: "Agent turn is not active.",
          });
        }
        if (targetTurn.status === "interrupted" && command.commandType === "turn.steer") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            reason: "Interrupted Agent turns require an explicit revision resume.",
          });
        }

        await transaction
          .updateTable("agent_content_blocks")
          .set({ status: "interrupted", updated_at: occurredAt, completed_at: occurredAt })
          .where("turn_id", "=", targetTurn.turn_id)
          .where("status", "=", "active")
          .execute();
        const runtimeUsedMs =
          targetTurn.budget_runtime_used_ms +
          (targetTurn.runtime_started_at
            ? Math.max(0, occurredAt.getTime() - targetTurn.runtime_started_at.getTime())
            : 0);

        if (command.commandType === "turn.steer") {
          const messageId = ids.messageId();
          await transaction
            .updateTable("agent_turns")
            .set({
              status: "queued",
              generation: sql<number>`generation + 1`,
              pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
              pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
              pending_read_tool_attempt_id: null,
              budget_runtime_used_ms: runtimeUsedMs,
              runtime_started_at: null,
            })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "steering_message.created",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { messageId, content: command.payload.content },
          });
          await appendEvent(transaction, {
            eventType: "turn.queued",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { messageId, status: "queued" },
          });
          await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            messageId,
          });
        }

        await appendEvent(transaction, {
          eventType: "turn.stop_requested",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { status: "stopping" },
        });
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "stopped",
            generation: sql<number>`generation + 1`,
            pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
            pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
            pending_read_tool_attempt_id: null,
            budget_runtime_used_ms: runtimeUsedMs,
            runtime_started_at: null,
            terminal_at: occurredAt,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "turn.stopped",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { status: "stopped" },
        });

        if (command.commandType === "turn.stop") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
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
            thinking_mode: conversation.thinking_mode,
            reasoning_effort: conversation.reasoning_effort,
            generation: 0,
            batch_id: null,
            budget_model_limit: Math.min(
              conversation.budget_model_limit,
              budgetLimits.modelContinuations,
            ),
            budget_model_used: 0,
            budget_tool_limit: Math.min(conversation.budget_tool_limit, budgetLimits.toolCalls),
            budget_tool_used: 0,
            budget_runtime_limit_ms: budgetLimits.runtimeMs,
            budget_runtime_used_ms: 0,
            runtime_started_at: null,
            terminal_at: null,
            pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
            pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
            pending_read_tool_attempt_id: null,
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
        await options.turnWakeupPublisher.enqueue(transaction, turnId);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId,
          messageId,
        });
      }

      if (command.commandType === "turn.interrupt") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        if (
          !targetTurn ||
          !INTERRUPTIBLE_TURN_STATUSES.includes(
            targetTurn.status as (typeof INTERRUPTIBLE_TURN_STATUSES)[number],
          )
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Agent turn cannot be interrupted from its current state.",
          });
        }

        await transaction
          .updateTable("agent_content_blocks")
          .set({ status: "interrupted", updated_at: occurredAt, completed_at: occurredAt })
          .where("turn_id", "=", targetTurn.turn_id)
          .where("status", "=", "active")
          .execute();
        const pendingToolCalls = await transaction
          .selectFrom("agent_editor_tool_calls")
          .select(["tool_call_id", "name"])
          .where("turn_id", "=", targetTurn.turn_id)
          .where("status", "in", ["requested", "awaiting_clarification"])
          .forUpdate()
          .execute();
        for (const toolCall of pendingToolCalls) {
          const result = parseAgentEditorToolResult({
            toolCallId: toolCall.tool_call_id,
            name: toolCall.name,
            status: "revision_conflict",
            summary: "文档已发生外部修改，未执行的编辑器请求已取消。",
            data: {
              documentRevision: command.payload.documentRevision,
              error: {
                code: "document_revision_changed",
                message: "The document revision changed outside this Agent execution batch.",
              },
            },
          });
          await transaction
            .updateTable("agent_editor_tool_calls")
            .set({ status: "failed", result, updated_at: occurredAt })
            .where("tool_call_id", "=", toolCall.tool_call_id)
            .executeTakeFirstOrThrow();
        }
        await transaction
          .updateTable("agent_approval_proposals")
          .set({
            decision: "expired",
            decision_reason: "document_revision_changed",
            resolved_at: occurredAt,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .where("decision", "=", "pending")
          .execute();

        const runtimeUsedMs =
          targetTurn.budget_runtime_used_ms +
          (targetTurn.runtime_started_at
            ? Math.max(0, occurredAt.getTime() - targetTurn.runtime_started_at.getTime())
            : 0);
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "interrupted",
            generation: sql<number>`generation + 1`,
            pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
            pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
            pending_read_tool_attempt_id: null,
            budget_runtime_used_ms: runtimeUsedMs,
            runtime_started_at: null,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "turn.interrupted",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: {
            status: "interrupted",
            reason: command.payload.reason,
            previousDocumentRevision: command.payload.previousDocumentRevision,
            documentRevision: command.payload.documentRevision,
          },
        });

        const leaseRow = await transaction
          .selectFrom("agent_write_leases")
          .selectAll()
          .where("document_ref", "=", command.documentRef)
          .forUpdate()
          .executeTakeFirst();
        const currentLease = leaseRow ? writeLeaseSnapshot(leaseRow) : undefined;
        if (leaseRow && currentLease) {
          await transaction
            .updateTable("agent_write_leases")
            .set({
              owner_id: null,
              owner_conversation_id: null,
              expires_at: null,
              renewed_at: null,
              updated_at: occurredAt,
            })
            .where("document_ref", "=", command.documentRef)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "write_lease.lost",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            occurredAt,
            causationId: command.commandId,
            correlationId: command.documentRef,
            payload: {
              ownerId: currentLease.ownerId,
              fencingToken: currentLease.fencingToken,
              reason: "document_revision_changed",
              lostAt: occurredAt.toISOString(),
            },
          });
        }
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
        });
      }

      if (command.commandType === "turn.resume") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const interruptionEvent = targetTurn
          ? await transaction
              .selectFrom("agent_events")
              .select("payload")
              .where("turn_id", "=", targetTurn.turn_id)
              .where("event_type", "=", "turn.interrupted")
              .orderBy("cursor", "desc")
              .executeTakeFirst()
          : undefined;
        if (
          !targetTurn ||
          targetTurn.status !== "interrupted" ||
          interruptionEvent?.payload.documentRevision !== command.payload.documentRevision
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason:
              targetTurn?.status === "interrupted"
                ? "Agent turn must resume from its interrupted document revision."
                : "Agent turn is not interrupted.",
          });
        }
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "queued",
            generation: sql<number>`generation + 1`,
            pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
            pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
            pending_read_tool_attempt_id: null,
            runtime_started_at: null,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "turn.continued",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: {
            status: "queued",
            reason: "revision_resume",
            documentRevision: command.payload.documentRevision,
          },
        });
        await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
        });
      }

      if (command.commandType === "turn.continue") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const continuePayload = command.payload;
        if ("content" in continuePayload) {
          if (!targetTurn || targetTurn.status !== "partially_completed") {
            return saveAcceptance(transaction, command.documentRef, command.commandId, {
              status: "rejected",
              commandId: command.commandId,
              outcome: "rejected",
              conversationId: command.conversationId,
              turnId: continuePayload.turnId,
              reason: "Agent turn is not partially completed.",
            });
          }
          if (targetTurn.batch_id !== continuePayload.batchId) {
            return saveAcceptance(transaction, command.documentRef, command.commandId, {
              status: "rejected",
              commandId: command.commandId,
              outcome: "rejected",
              conversationId: command.conversationId,
              turnId: targetTurn.turn_id,
              reason: "Execution batch does not match the partially completed Agent turn.",
            });
          }
          const messageId = ids.messageId();
          await transaction
            .updateTable("agent_turns")
            .set({
              status: "queued",
              generation: sql<number>`generation + 1`,
              pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
              pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
              pending_read_tool_attempt_id: null,
              runtime_started_at: null,
            })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await transaction
            .updateTable("agent_execution_batches")
            .set({ status: "active", updated_at: occurredAt })
            .where("batch_id", "=", continuePayload.batchId)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "steering_message.created",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId: continuePayload.batchId,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { messageId, content: continuePayload.content },
          });
          await appendEvent(transaction, {
            eventType: "turn.continued",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId: continuePayload.batchId,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { status: "queued", reason: "partial_correction" },
          });
          await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId: continuePayload.batchId,
            messageId,
          });
        }
        const requestedBudget = continuePayload.budget;
        const exceedsServerLimit =
          requestedBudget.modelContinuations > budgetLimits.modelContinuations ||
          requestedBudget.toolCalls > budgetLimits.toolCalls ||
          requestedBudget.runtimeMs > budgetLimits.runtimeMs;
        if (!targetTurn || targetTurn.status !== "awaiting_continue") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Agent turn is not awaiting continuation.",
          });
        }
        if (targetTurn.batch_id !== (continuePayload.batchId ?? null)) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            reason: "Execution batch does not match the waiting Agent turn.",
          });
        }
        if (exceedsServerLimit) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            reason: "Requested autonomy budget exceeds the server limit.",
          });
        }
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "queued",
            generation: sql<number>`generation + 1`,
            budget_model_limit: requestedBudget.modelContinuations,
            budget_model_used: 0,
            budget_tool_limit: requestedBudget.toolCalls,
            budget_tool_used: 0,
            budget_runtime_limit_ms: requestedBudget.runtimeMs,
            budget_runtime_used_ms: 0,
            runtime_started_at: null,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "turn.continued",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { status: "queued", budget: requestedBudget },
        });
        await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
        });
      }

      if (command.commandType === "tool.request_approval") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const proposal = command.payload.proposal;
        const toolCallRow = await transaction
          .selectFrom("agent_editor_tool_calls")
          .selectAll()
          .where("tool_call_id", "=", proposal.toolCallId)
          .where("turn_id", "=", command.payload.turnId)
          .forUpdate()
          .executeTakeFirst();
        const existingProposal = await transaction
          .selectFrom("agent_approval_proposals")
          .select("proposal_id")
          .where((expression) =>
            expression.or([
              expression("proposal_id", "=", proposal.proposalId),
              expression("tool_call_id", "=", proposal.toolCallId),
            ]),
          )
          .executeTakeFirst();
        const storedToolCall = toolCallRow
          ? parseAgentEditorToolCall({
              toolCallId: toolCallRow.tool_call_id,
              name: toolCallRow.name,
              arguments: toolCallRow.arguments,
            })
          : undefined;
        if (
          !targetTurn ||
          targetTurn.status !== "awaiting_tool_result" ||
          !toolCallRow ||
          toolCallRow.status !== "requested" ||
          existingProposal ||
          !storedToolCall ||
          !proposalMatchesToolCall(proposal, storedToolCall)
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Action Proposal does not match the pending editor tool request.",
          });
        }

        await transaction
          .insertInto("agent_approval_proposals")
          .values({
            proposal_id: proposal.proposalId,
            tool_call_id: proposal.toolCallId,
            turn_id: targetTurn.turn_id,
            document_ref: command.documentRef,
            tool_name: proposal.toolName,
            arguments: proposal.arguments,
            target_ids: jsonbValue(proposal.targetIds),
            impact: proposal.impact,
            document_revision: proposal.documentRevision,
            decision: "pending",
            decision_reason: null,
            created_at: occurredAt,
            resolved_at: null,
          })
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable("agent_turns")
          .set({ status: "awaiting_approval" })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "tool_call.approval_requested",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { proposal },
        });
        await appendEvent(transaction, {
          eventType: "turn.waiting",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { status: "awaiting_approval" },
        });
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
        });
      }

      if (command.commandType === "tool.resolve_approval") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const proposalRow = await transaction
          .selectFrom("agent_approval_proposals")
          .selectAll()
          .where("proposal_id", "=", command.payload.proposalId)
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .forUpdate()
          .executeTakeFirst();
        const toolCallRow = proposalRow
          ? await transaction
              .selectFrom("agent_editor_tool_calls")
              .selectAll()
              .where("tool_call_id", "=", proposalRow.tool_call_id)
              .where("turn_id", "=", command.payload.turnId)
              .forUpdate()
              .executeTakeFirst()
          : undefined;
        if (
          !targetTurn ||
          targetTurn.status !== "awaiting_approval" ||
          !proposalRow ||
          proposalRow.decision !== "pending" ||
          !toolCallRow ||
          toolCallRow.status !== "requested"
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Agent turn is not awaiting this Action Proposal decision.",
          });
        }
        const storedToolCall = parseAgentEditorToolCall({
          toolCallId: toolCallRow.tool_call_id,
          name: toolCallRow.name,
          arguments: toolCallRow.arguments,
        });
        const storedProposal: ActionProposal = {
          proposalId: proposalRow.proposal_id,
          toolCallId: proposalRow.tool_call_id,
          toolName: proposalRow.tool_name,
          arguments: proposalRow.arguments,
          targetIds: proposalRow.target_ids,
          impact: proposalRow.impact,
          documentRevision: proposalRow.document_revision,
        };
        const proposalIsCurrent = proposalMatchesToolCall(storedProposal, storedToolCall);
        const decision =
          command.payload.decision === "approved" &&
          (command.payload.documentRevision !== proposalRow.document_revision || !proposalIsCurrent)
            ? "expired"
            : command.payload.decision;
        const reason =
          decision === "expired"
            ? proposalIsCurrent
              ? "Document revision changed while the Action Proposal was pending."
              : "The pending Action Proposal no longer matches its editor tool request."
            : decision === "rejected"
              ? "User rejected the Action Proposal."
              : undefined;
        await transaction
          .updateTable("agent_approval_proposals")
          .set({
            decision,
            decision_reason: reason ?? null,
            resolved_at: occurredAt,
          })
          .where("proposal_id", "=", proposalRow.proposal_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "tool_call.approval_resolved",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: {
            proposalId: proposalRow.proposal_id,
            toolCallId: toolCallRow.tool_call_id,
            decision,
            ...(reason ? { reason } : {}),
          },
        });

        if (decision === "approved") {
          await transaction
            .updateTable("agent_turns")
            .set({ status: "awaiting_tool_result" })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "tool_call.requested",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: {
              summary: `已批准执行 ${storedToolCall.name}。`,
              toolCall: storedToolCall,
              ...(toolCallRow.arguments_hash ? { argumentsHash: toolCallRow.arguments_hash } : {}),
              approvedProposalId: proposalRow.proposal_id,
            },
          });
          await appendEvent(transaction, {
            eventType: "turn.waiting",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { status: "awaiting_tool_result" },
          });
        } else {
          const result = parseAgentEditorToolResult({
            toolCallId: toolCallRow.tool_call_id,
            name: toolCallRow.name,
            status: decision === "expired" ? "revision_conflict" : "rejected",
            summary:
              decision === "expired" ? "文档已变化，旧操作提案已过期。" : "用户拒绝了该操作提案。",
            data: {
              documentRevision: command.payload.documentRevision,
              error: {
                code: decision === "expired" ? "stale_approval" : "approval_rejected",
                message: reason ?? "Action Proposal was not approved.",
              },
            },
          });
          await transaction
            .updateTable("agent_editor_tool_calls")
            .set({ status: "failed", result, updated_at: occurredAt })
            .where("tool_call_id", "=", toolCallRow.tool_call_id)
            .executeTakeFirstOrThrow();
          await transaction
            .updateTable("agent_turns")
            .set({ status: "queued", generation: sql<number>`generation + 1` })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "tool_call.failed",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { summary: result.summary, result },
          });
          await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        }
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
        });
      }

      if (command.commandType === "tool.receipt") {
        const receipt = command.payload.receipt;
        const existingReceipt = await transaction
          .selectFrom("agent_execution_receipts")
          .selectAll()
          .where("document_ref", "=", command.documentRef)
          .where("tool_call_id", "=", receipt.toolCallId)
          .forUpdate()
          .executeTakeFirst();
        if (existingReceipt) {
          if (!persistedReceiptMatches(existingReceipt, receipt, command.payload.turnId)) {
            return saveAcceptance(transaction, command.documentRef, command.commandId, {
              status: "rejected",
              commandId: command.commandId,
              outcome: "rejected",
              conversationId: command.conversationId,
              turnId: command.payload.turnId,
              reason: "Execution Receipt conflicts with the persisted receipt.",
            });
          }
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "duplicate",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            batchId: receipt.batchId,
          });
        }

        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const toolCallRow = await transaction
          .selectFrom("agent_editor_tool_calls")
          .selectAll()
          .where("tool_call_id", "=", receipt.toolCallId)
          .where("turn_id", "=", command.payload.turnId)
          .forUpdate()
          .executeTakeFirst();
        const lease = await transaction
          .selectFrom("agent_write_leases")
          .select(["owner_conversation_id", "fencing_token", "expires_at"])
          .where("document_ref", "=", command.documentRef)
          .forUpdate()
          .executeTakeFirst();
        const storedToolCall = toolCallRow
          ? parseAgentEditorToolCall({
              toolCallId: toolCallRow.tool_call_id,
              name: toolCallRow.name,
              arguments: toolCallRow.arguments,
            })
          : undefined;
        const concurrentReceipt = await transaction
          .selectFrom("agent_execution_receipts")
          .selectAll()
          .where("document_ref", "=", command.documentRef)
          .where("tool_call_id", "=", receipt.toolCallId)
          .executeTakeFirst();
        if (concurrentReceipt) {
          if (!persistedReceiptMatches(concurrentReceipt, receipt, command.payload.turnId)) {
            return saveAcceptance(transaction, command.documentRef, command.commandId, {
              status: "rejected",
              commandId: command.commandId,
              outcome: "rejected",
              conversationId: command.conversationId,
              turnId: command.payload.turnId,
              reason: "Execution Receipt conflicts with the persisted receipt.",
            });
          }
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "duplicate",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            batchId: receipt.batchId,
          });
        }
        const resultData = receipt.result.data;
        const validResultData =
          "previousDocumentRevision" in resultData &&
          resultData.previousDocumentRevision === receipt.beforeRevision &&
          resultData.documentRevision === receipt.afterRevision;
        const validLease =
          lease?.owner_conversation_id === command.conversationId &&
          Number(lease.fencing_token) === receipt.fencingToken &&
          lease.expires_at !== null &&
          lease.expires_at.getTime() > occurredAt.getTime();
        const validStoredRequest =
          storedToolCall !== undefined &&
          isPersistentCanvasToolCall(storedToolCall) &&
          storedToolCall.arguments.expectedRevision === receipt.expectedRevision &&
          storedToolCall.arguments.fencingToken === receipt.fencingToken &&
          toolCallRow?.arguments_hash === receipt.argumentsHash &&
          agentToolArgumentsHash(storedToolCall.arguments) === receipt.argumentsHash;
        if (
          !targetTurn ||
          targetTurn.status !== "awaiting_tool_result" ||
          !toolCallRow ||
          toolCallRow.status !== "requested" ||
          receipt.documentRef !== command.documentRef ||
          receipt.result.toolCallId !== receipt.toolCallId ||
          receipt.result.name !== storedToolCall?.name ||
          receipt.result.status !== "changed" ||
          receipt.beforeRevision !== receipt.expectedRevision ||
          receipt.afterRevision <= receipt.beforeRevision ||
          !validResultData ||
          !validLease ||
          !validStoredRequest ||
          (targetTurn.batch_id !== null && targetTurn.batch_id !== receipt.batchId)
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Execution Receipt does not match the pending write request and lease.",
          });
        }

        if (targetTurn.batch_id === null) {
          await transaction
            .insertInto("agent_execution_batches")
            .values({
              batch_id: receipt.batchId,
              turn_id: targetTurn.turn_id,
              document_ref: command.documentRef,
              source: "agent",
              status: "active",
              committed_effect_count: 1,
              created_at: occurredAt,
              updated_at: occurredAt,
            })
            .executeTakeFirstOrThrow();
        } else {
          await transaction
            .updateTable("agent_execution_batches")
            .set({
              status: "active",
              committed_effect_count: sql<number>`committed_effect_count + 1`,
              updated_at: occurredAt,
            })
            .where("batch_id", "=", receipt.batchId)
            .executeTakeFirstOrThrow();
        }
        const executionBatch = await transaction
          .selectFrom("agent_execution_batches")
          .select("committed_effect_count")
          .where("batch_id", "=", receipt.batchId)
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto("agent_execution_receipts")
          .values({
            document_ref: command.documentRef,
            tool_call_id: receipt.toolCallId,
            turn_id: targetTurn.turn_id,
            batch_id: receipt.batchId,
            fencing_token: receipt.fencingToken,
            arguments_hash: receipt.argumentsHash,
            expected_revision: receipt.expectedRevision,
            before_revision: receipt.beforeRevision,
            after_revision: receipt.afterRevision,
            result: receipt.result,
            commit_id: receipt.commit.commitId,
            commit_revision: receipt.commit.revision,
            created_at: occurredAt,
          })
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable("agent_editor_tool_calls")
          .set({ status: "completed", result: receipt.result, updated_at: occurredAt })
          .where("tool_call_id", "=", receipt.toolCallId)
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable("agent_turns")
          .set({
            status: "queued",
            generation: sql<number>`generation + 1`,
            batch_id: receipt.batchId,
          })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "tool_call.completed",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          batchId: receipt.batchId,
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { summary: receipt.result.summary, result: receipt.result },
        });
        await appendEvent(transaction, {
          eventType: "batch.effect_committed",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          batchId: receipt.batchId,
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: {
            effect: {
              toolCallId: receipt.toolCallId,
              name: receipt.result.name,
              summary: receipt.result.summary,
            },
            committedEffectCount: executionBatch.committed_effect_count,
          },
        });
        await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          batchId: receipt.batchId,
        });
      }

      if (command.commandType === "tool.result") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const result = command.payload.result;
        const toolCall = await transaction
          .selectFrom("agent_editor_tool_calls")
          .selectAll()
          .where("tool_call_id", "=", result.toolCallId)
          .where("turn_id", "=", command.payload.turnId)
          .forUpdate()
          .executeTakeFirst();
        const isRequestedResult =
          targetTurn?.status === "awaiting_tool_result" && toolCall?.status === "requested";
        const invalidatesClarification =
          targetTurn?.status === "awaiting_clarification" &&
          toolCall?.status === "awaiting_clarification" &&
          result.status === "reconciliation_required";
        if (
          !targetTurn ||
          !toolCall ||
          (!isRequestedResult && !invalidatesClarification) ||
          toolCall.name !== result.name
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Agent turn is not awaiting this editor tool result.",
          });
        }

        if (isPersistentCanvasToolName(toolCall.name) && result.status === "changed") {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "A changed persistent canvas write requires an Execution Receipt.",
          });
        }

        if (result.status === "needs_clarification") {
          if (clarificationCandidates(result).length === 0) {
            return saveAcceptance(transaction, command.documentRef, command.commandId, {
              status: "rejected",
              commandId: command.commandId,
              outcome: "rejected",
              conversationId: command.conversationId,
              turnId: targetTurn.turn_id,
              reason: "Clarification result requires at least one candidate.",
            });
          }
          await transaction
            .updateTable("agent_editor_tool_calls")
            .set({ status: "awaiting_clarification", result, updated_at: occurredAt })
            .where("tool_call_id", "=", result.toolCallId)
            .executeTakeFirstOrThrow();
          await transaction
            .updateTable("agent_turns")
            .set({ status: "awaiting_clarification" })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "tool_call.needs_clarification",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { summary: result.summary, result },
          });
          await appendEvent(transaction, {
            eventType: "turn.waiting",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { status: "awaiting_clarification" },
          });
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
          });
        }

        if (result.status === "reconciliation_required") {
          await transaction
            .updateTable("agent_editor_tool_calls")
            .set({ status: "failed", result, updated_at: occurredAt })
            .where("tool_call_id", "=", result.toolCallId)
            .executeTakeFirstOrThrow();
          await transaction
            .updateTable("agent_turns")
            .set({
              status: "reconciliation_required",
              runtime_started_at: null,
              terminal_at: occurredAt,
            })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "tool_call.failed",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { summary: result.summary, result },
          });
          await appendEvent(transaction, {
            eventType: "turn.reconciliation_required",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: {
              status: "reconciliation_required",
              toolCallId: result.toolCallId,
              summary: result.summary,
            },
          });
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          });
        }

        const failed = ["failed", "rejected", "revision_conflict"].includes(result.status);
        await transaction
          .updateTable("agent_editor_tool_calls")
          .set({ status: failed ? "failed" : "completed", result, updated_at: occurredAt })
          .where("tool_call_id", "=", result.toolCallId)
          .executeTakeFirstOrThrow();
        const batchId = targetTurn.batch_id;
        const partiallyCompleted = failed && batchId !== null;
        if (partiallyCompleted && batchId) {
          const receiptRows = await transaction
            .selectFrom("agent_execution_receipts")
            .select("result")
            .where("turn_id", "=", targetTurn.turn_id)
            .orderBy("created_at", "asc")
            .execute();
          const completed = receiptRows.map(({ result: committedResult }) => ({
            toolCallId: committedResult.toolCallId,
            name: committedResult.name,
            summary: committedResult.summary,
          }));
          const failedRows = await transaction
            .selectFrom("agent_editor_tool_calls")
            .select("result")
            .where("turn_id", "=", targetTurn.turn_id)
            .where("status", "=", "failed")
            .where("result", "is not", null)
            .orderBy("created_at", "asc")
            .execute();
          const incomplete = failedRows.flatMap(({ result: failedToolResult }) =>
            failedToolResult
              ? [
                  {
                    toolCallId: failedToolResult.toolCallId,
                    name: failedToolResult.name,
                    summary: failedToolResult.summary,
                  },
                ]
              : [],
          );
          await transaction
            .updateTable("agent_turns")
            .set({
              status: "partially_completed",
              runtime_started_at: null,
              terminal_at: occurredAt,
            })
            .where("turn_id", "=", targetTurn.turn_id)
            .executeTakeFirstOrThrow();
          await transaction
            .updateTable("agent_execution_batches")
            .set({ status: "partially_completed", updated_at: occurredAt })
            .where("batch_id", "=", batchId)
            .executeTakeFirstOrThrow();
          await appendEvent(transaction, {
            eventType: "tool_call.failed",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: { summary: result.summary, result },
          });
          await appendEvent(transaction, {
            eventType: "turn.partially_completed",
            documentRef: command.documentRef,
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId,
            occurredAt,
            causationId: command.commandId,
            correlationId: targetTurn.turn_id,
            payload: {
              status: "partially_completed",
              completed,
              incomplete,
              error: resultError(result),
            },
          });
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "accepted",
            commandId: command.commandId,
            outcome: "accepted",
            conversationId: command.conversationId,
            turnId: targetTurn.turn_id,
            batchId,
          });
        }
        await transaction
          .updateTable("agent_turns")
          .set({ status: "queued", generation: sql<number>`generation + 1` })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: failed ? "tool_call.failed" : "tool_call.completed",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { summary: result.summary, result },
        });
        await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
        });
      }

      if (command.commandType === "tool.resolve_clarification") {
        const targetTurn = await transaction
          .selectFrom("agent_turns")
          .selectAll()
          .where("turn_id", "=", command.payload.turnId)
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .forUpdate()
          .executeTakeFirst();
        const toolCall = await transaction
          .selectFrom("agent_editor_tool_calls")
          .selectAll()
          .where("tool_call_id", "=", command.payload.toolCallId)
          .where("turn_id", "=", command.payload.turnId)
          .forUpdate()
          .executeTakeFirst();
        const candidate = toolCall?.result
          ? clarificationCandidates(toolCall.result).find(
              (item) => item.candidateId === command.payload.candidateId,
            )
          : undefined;
        if (
          !targetTurn ||
          targetTurn.status !== "awaiting_clarification" ||
          !toolCall ||
          toolCall.status !== "awaiting_clarification" ||
          !toolCall.result ||
          !candidate
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Agent turn is not awaiting this clarification choice.",
          });
        }
        const clarificationRevision = resultDocumentRevision(toolCall.result);
        if (
          command.payload.documentRevision !== undefined &&
          command.payload.documentRevision !== clarificationRevision
        ) {
          return saveAcceptance(transaction, command.documentRef, command.commandId, {
            status: "rejected",
            commandId: command.commandId,
            outcome: "rejected",
            conversationId: command.conversationId,
            turnId: command.payload.turnId,
            reason: "Clarification candidates belong to a different document revision.",
          });
        }
        const resolvedResult = parseAgentEditorToolResult({
          toolCallId: toolCall.tool_call_id,
          name: toolCall.name,
          status: "noop",
          summary: `用户选择了 ${candidate.label}。`,
          data: {
            documentRevision: clarificationRevision,
            targetIds: [candidate.targetId],
            ...(candidate.portId === undefined
              ? {}
              : {
                  resolvedPorts: [{ nodeId: candidate.targetId, portId: candidate.portId }],
                }),
          },
        });
        await transaction
          .updateTable("agent_editor_tool_calls")
          .set({ status: "completed", result: resolvedResult, updated_at: occurredAt })
          .where("tool_call_id", "=", toolCall.tool_call_id)
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable("agent_turns")
          .set({ status: "queued", generation: sql<number>`generation + 1` })
          .where("turn_id", "=", targetTurn.turn_id)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "tool_call.completed",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
          ...(targetTurn.batch_id ? { batchId: targetTurn.batch_id } : {}),
          occurredAt,
          causationId: command.commandId,
          correlationId: targetTurn.turn_id,
          payload: { summary: resolvedResult.summary, result: resolvedResult },
        });
        await options.turnWakeupPublisher.enqueue(transaction, targetTurn.turn_id);
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
          turnId: targetTurn.turn_id,
        });
      }

      const existingActiveTurn = await transaction
        .selectFrom("agent_turns")
        .select("turn_id")
        .where("document_ref", "=", command.documentRef)
        .where("conversation_id", "=", command.conversationId)
        .where("status", "in", ACTIVE_TURN_STATUSES)
        .executeTakeFirst();
      if (existingActiveTurn) {
        return saveAcceptance(transaction, command.documentRef, command.commandId, {
          status: "rejected",
          commandId: command.commandId,
          outcome: "rejected",
          conversationId: command.conversationId,
          turnId: existingActiveTurn.turn_id,
          reason: "Agent conversation already has an active turn; send a steering message.",
        });
      }

      await transaction
        .updateTable("agent_conversations")
        .set({ last_used_at: occurredAt, updated_at: occurredAt })
        .where("document_ref", "=", command.documentRef)
        .where("conversation_id", "=", command.conversationId)
        .executeTakeFirstOrThrow();
      await appendEvent(transaction, {
        eventType: "conversation.selected",
        documentRef: command.documentRef,
        conversationId: command.conversationId,
        occurredAt,
        causationId: command.commandId,
        correlationId: command.conversationId,
        payload: {},
      });
      if (conversation.title_source === "placeholder") {
        const title = generatedConversationTitle(command.payload.content);
        await transaction
          .updateTable("agent_conversations")
          .set({ title, title_source: "generated" })
          .where("document_ref", "=", command.documentRef)
          .where("conversation_id", "=", command.conversationId)
          .executeTakeFirstOrThrow();
        await appendEvent(transaction, {
          eventType: "conversation.title_updated",
          documentRef: command.documentRef,
          conversationId: command.conversationId,
          occurredAt,
          causationId: command.commandId,
          correlationId: command.conversationId,
          payload: { title },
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
          thinking_mode: conversation.thinking_mode,
          reasoning_effort: conversation.reasoning_effort,
          generation: 0,
          batch_id: null,
          budget_model_limit: Math.min(
            conversation.budget_model_limit,
            budgetLimits.modelContinuations,
          ),
          budget_model_used: 0,
          budget_tool_limit: Math.min(conversation.budget_tool_limit, budgetLimits.toolCalls),
          budget_tool_used: 0,
          budget_runtime_limit_ms: budgetLimits.runtimeMs,
          budget_runtime_used_ms: 0,
          runtime_started_at: null,
          terminal_at: null,
          pending_plan_tool_calls: jsonbValue<AgentPlanToolCall[]>([]),
          pending_read_tool_calls: jsonbValue<ReadOnlyEditorToolCall[]>([]),
          pending_read_tool_attempt_id: null,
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
      await options.turnWakeupPublisher.enqueue(transaction, turnId);
      return saveAcceptance(transaction, command.documentRef, command.commandId, {
        status: "accepted",
        commandId: command.commandId,
        outcome: "accepted",
        conversationId: command.conversationId,
        turnId,
        messageId,
      });
    };
    const acceptance = await database.transaction().execute(processCommand);
    if (
      acceptance.status === "accepted" &&
      (command.commandType === "turn.steer" ||
        command.commandType === "turn.stop" ||
        command.commandType === "turn.stop_and_start" ||
        command.commandType === "turn.interrupt")
    ) {
      options.turnInterrupter?.interruptTurn(command.payload.turnId);
    }
    for (const turnId of interruptedTurnIds) options.turnInterrupter?.interruptTurn(turnId);
    return acceptance;
  }

  async function listEvents(
    documentRef: string,
    afterCursor?: string,
    principal?: AgentPrincipal,
  ): Promise<AgentEvent[]> {
    await assertDocumentOwner(requestPrincipal(principal), documentRef);
    let query = database
      .selectFrom("agent_events")
      .selectAll()
      .where("document_ref", "=", documentRef);
    if (afterCursor !== undefined) query = query.where("cursor", ">", decodeCursor(afterCursor));
    const rows = await query.orderBy("cursor", "asc").execute();

    return rows.map((row) =>
      parseAgentEvent({
        streamItemType: "event",
        protocolVersion,
        eventId: row.event_id,
        cursor: encodeCursor(row.cursor),
        eventType: row.event_type,
        documentRef: row.document_ref,
        conversationId: row.conversation_id,
        ...(row.turn_id ? { turnId: row.turn_id } : {}),
        ...(row.batch_id ? { batchId: row.batch_id } : {}),
        occurredAt: row.occurred_at.toISOString(),
        causationId: row.causation_id,
        correlationId: row.correlation_id,
        payload: row.payload,
      }),
    );
  }

  async function listActiveContent(
    documentRef: string,
    principal?: AgentPrincipal,
  ): Promise<ActiveContentBlock[]> {
    await assertDocumentOwner(requestPrincipal(principal), documentRef);
    const rows = await database
      .selectFrom("agent_content_blocks")
      .select(["conversation_id", "turn_id", "block_id", "attempt_id", "kind", "text"])
      .where("document_ref", "=", documentRef)
      .where("status", "=", "active")
      .orderBy("created_at", "asc")
      .orderBy("block_id", "asc")
      .execute();

    return rows.map((row) => ({
      conversationId: row.conversation_id,
      turnId: row.turn_id,
      blockId: row.block_id,
      attemptId: row.attempt_id,
      kind: row.kind,
      text: row.text,
    }));
  }

  return { execute, listEvents, listActiveContent };
}
