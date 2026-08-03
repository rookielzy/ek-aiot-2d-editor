import type { Kysely } from "kysely";
import {
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  parseAgentPlanToolCall,
} from "@ek-aiot/agent-protocol";

import type { AgentDatabase } from "./database.js";
import {
  projectModelContext,
  type ModelContextProjection,
  type ModelContextProjectionOptions,
  type ModelContextToolCall,
} from "./model-context.js";

export interface LoadModelContextProjectionInput {
  turnId: string;
  documentRef: string;
  conversationId: string;
  currentUserMessage: string;
}

export async function loadModelContextProjection(
  database: Kysely<AgentDatabase>,
  input: LoadModelContextProjectionInput,
  options: ModelContextProjectionOptions & { clock?: () => Date } = {},
): Promise<ModelContextProjection> {
  const [eventRows, editorToolRows, planToolRows, contentBlockRows] = await Promise.all([
    database
      .selectFrom("agent_events")
      .select(["cursor", "event_type", "turn_id", "payload"])
      .where("document_ref", "=", input.documentRef)
      .where("conversation_id", "=", input.conversationId)
      .orderBy("cursor", "asc")
      .execute(),
    database
      .selectFrom("agent_editor_tool_calls as tool")
      .innerJoin("agent_turns as turn", "turn.turn_id", "tool.turn_id")
      .select([
        "tool.tool_call_id",
        "tool.provider_tool_call_id",
        "tool.turn_id",
        "tool.attempt_id",
        "tool.name",
        "tool.arguments",
        "tool.status",
        "tool.result",
        "tool.created_at",
      ])
      .where("turn.document_ref", "=", input.documentRef)
      .where("turn.conversation_id", "=", input.conversationId)
      .execute(),
    database
      .selectFrom("agent_plan_tool_calls as tool")
      .innerJoin("agent_turns as turn", "turn.turn_id", "tool.turn_id")
      .select([
        "tool.tool_call_id",
        "tool.turn_id",
        "tool.attempt_id",
        "tool.name",
        "tool.arguments",
        "tool.plan_version",
        "tool.created_at",
      ])
      .where("turn.document_ref", "=", input.documentRef)
      .where("turn.conversation_id", "=", input.conversationId)
      .execute(),
    database
      .selectFrom("agent_content_blocks")
      .select(["turn_id", "attempt_id", "kind", "status", "text"])
      .where("turn_id", "=", input.turnId)
      .orderBy("created_at", "asc")
      .orderBy("attempt_id", "asc")
      .execute(),
  ]);

  const orderedToolCalls = [
    ...editorToolRows.map((row) => ({
      createdAt: row.created_at,
      toolCall: {
        internalToolCallId: row.tool_call_id,
        turnId: row.turn_id,
        ...(row.attempt_id ? { attemptId: row.attempt_id } : {}),
        call: parseAgentEditorToolCall({
          toolCallId: row.provider_tool_call_id ?? row.tool_call_id,
          name: row.name,
          arguments: row.arguments,
        }),
        status: row.status,
        result: row.result ? parseAgentEditorToolResult(row.result) : null,
      } satisfies ModelContextToolCall,
    })),
    ...planToolRows.map((row) => ({
      createdAt: row.created_at,
      toolCall: {
        internalToolCallId: row.tool_call_id,
        turnId: row.turn_id,
        ...(row.attempt_id ? { attemptId: row.attempt_id } : {}),
        call: parseAgentPlanToolCall({
          toolCallId: row.tool_call_id,
          name: row.name,
          arguments: row.arguments,
        }),
        status: "completed" as const,
        result: {
          toolCallId: row.tool_call_id,
          name: row.name,
          status: "noop" as const,
          summary: `Applied ${row.name} as plan version ${row.plan_version}.`,
          data: { planVersion: row.plan_version },
        },
      } satisfies ModelContextToolCall,
    })),
  ]
    .sort(
      (left, right) =>
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.toolCall.internalToolCallId.localeCompare(right.toolCall.internalToolCallId),
    )
    .map(({ toolCall }, index) => ({ ...toolCall, sequence: index + 1 }));

  const { clock, ...projectionOptions } = options;
  const projection = projectModelContext(
    {
      currentTurnId: input.turnId,
      currentUserMessage: input.currentUserMessage,
      events: eventRows.map((row) => ({
        cursor: row.cursor,
        eventType: row.event_type,
        turnId: row.turn_id,
        payload: row.payload,
      })),
      toolCalls: orderedToolCalls,
      contentBlocks: contentBlockRows.map((row) => ({
        turnId: row.turn_id,
        attemptId: row.attempt_id,
        kind: row.kind,
        status: row.status,
        text: row.text,
      })),
    },
    projectionOptions,
  );
  const occurredAt = clock?.() ?? new Date();
  await database
    .insertInto("agent_context_summaries")
    .values({
      document_ref: input.documentRef,
      conversation_id: input.conversationId,
      summary_text: projection.rollingSummary.text,
      covered_event_cursor: projection.audit.coveredEventCursor,
      workspace_revision: projection.audit.workspaceRevision,
      created_at: occurredAt,
      updated_at: occurredAt,
    })
    .onConflict((conflict) =>
      conflict.columns(["document_ref", "conversation_id"]).doUpdateSet({
        summary_text: projection.rollingSummary.text,
        covered_event_cursor: projection.audit.coveredEventCursor,
        workspace_revision: projection.audit.workspaceRevision,
        updated_at: occurredAt,
      }),
    )
    .executeTakeFirstOrThrow();
  return projection;
}
