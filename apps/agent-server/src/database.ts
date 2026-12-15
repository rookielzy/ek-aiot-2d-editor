import {
  Kysely,
  PostgresDialect,
  sql,
  type ColumnType,
  type Generated,
  type RawBuilder,
} from "kysely";
import { Pool } from "pg";

import type {
  AgentCommand,
  AgentCommandAcceptance,
  AgentReasoningEffort,
  AgentThinkingMode,
  ActionProposal,
  AgentEditorToolCall,
  AgentEditorToolResult,
  AgentEvent,
  AgentPlanStep,
  AgentPlanToolCall,
  ReadOnlyEditorToolCall,
} from "@ek-aiot/agent-protocol";

type Timestamp = ColumnType<Date, Date, never>;
type MutableTimestamp = ColumnType<Date, Date, Date>;
type NullableMutableTimestamp = ColumnType<Date | null, Date | null, Date | null>;
type JsonColumn<T> = ColumnType<T, T, T>;

export interface AgentDocumentPrincipalsTable {
  document_ref: string;
  principal_id: string;
  claimed_at: Timestamp;
}

export interface AgentCommandsTable {
  command_id: string;
  command_fingerprint: string;
  command_type: AgentCommand["commandType"];
  document_ref: string;
  conversation_id: string;
  acceptance: JsonColumn<AgentCommandAcceptance | null>;
  created_at: Timestamp;
}

export interface AgentConversationsTable {
  document_ref: string;
  conversation_id: string;
  title: string | null;
  title_source: "placeholder" | "generated" | "manual";
  state: "active" | "archived" | "deleted";
  thinking_mode: AgentThinkingMode;
  reasoning_effort: AgentReasoningEffort;
  budget_model_limit: number;
  budget_tool_limit: number;
  last_used_at: MutableTimestamp;
  created_at: Timestamp;
  updated_at: MutableTimestamp;
  deleted_at: NullableMutableTimestamp;
}

export interface AgentTurnsTable {
  turn_id: string;
  document_ref: string;
  conversation_id: string;
  message_id: string;
  status:
    | "queued"
    | "running"
    | "awaiting_approval"
    | "awaiting_clarification"
    | "awaiting_tool_result"
    | "awaiting_write_lease"
    | "awaiting_continue"
    | "interrupted"
    | "partially_completed"
    | "reconciliation_required"
    | "completed"
    | "stopped"
    | "failed";
  thinking_mode: AgentThinkingMode;
  reasoning_effort: AgentReasoningEffort;
  generation: number;
  batch_id: string | null;
  budget_model_limit: number;
  budget_model_used: number;
  budget_tool_limit: number;
  budget_tool_used: number;
  budget_runtime_limit_ms: number;
  budget_runtime_used_ms: number;
  runtime_started_at: NullableMutableTimestamp;
  terminal_at: NullableMutableTimestamp;
  pending_plan_tool_calls: JsonColumn<AgentPlanToolCall[]>;
  pending_read_tool_calls: JsonColumn<ReadOnlyEditorToolCall[]>;
  pending_read_tool_attempt_id: string | null;
  created_at: Timestamp;
}

export interface AgentEventsTable {
  cursor: Generated<string>;
  event_id: string;
  event_type: AgentEvent["eventType"];
  document_ref: string;
  conversation_id: string;
  turn_id: string | null;
  batch_id: string | null;
  occurred_at: Timestamp;
  causation_id: string;
  correlation_id: string;
  payload: JsonColumn<Record<string, unknown>>;
}

export interface AgentPlanVersionsTable {
  plan_id: string;
  turn_id: string;
  version: number;
  change: "created" | "replanned" | "step_updated";
  steps: JsonColumn<AgentPlanStep[]>;
  created_at: Timestamp;
}

export interface AgentPlanToolCallsTable {
  tool_call_id: string;
  turn_id: string;
  attempt_id: string | null;
  name: "plan.replace" | "plan.update_step";
  arguments: JsonColumn<Record<string, unknown>>;
  plan_version: number;
  created_at: Timestamp;
}

export interface AgentEditorToolCallsTable {
  tool_call_id: string;
  provider_tool_call_id: string | null;
  turn_id: string;
  attempt_id: string | null;
  name: AgentEditorToolCall["name"];
  arguments: JsonColumn<AgentEditorToolCall["arguments"]>;
  arguments_hash: string | null;
  status: "requested" | "awaiting_clarification" | "completed" | "failed";
  result: JsonColumn<AgentEditorToolResult | null>;
  created_at: Timestamp;
  updated_at: MutableTimestamp;
}

export interface AgentExecutionBatchesTable {
  batch_id: string;
  turn_id: string;
  document_ref: string;
  source: "agent";
  status: "active" | "partially_completed" | "completed";
  committed_effect_count: number;
  created_at: Timestamp;
  updated_at: MutableTimestamp;
}

export interface AgentExecutionReceiptsTable {
  document_ref: string;
  tool_call_id: string;
  turn_id: string;
  batch_id: string;
  fencing_token: ColumnType<string, number, number>;
  arguments_hash: string;
  expected_revision: number;
  before_revision: number;
  after_revision: number;
  result: JsonColumn<AgentEditorToolResult>;
  commit_id: string;
  commit_revision: number;
  created_at: Timestamp;
}

export interface AgentApprovalProposalsTable {
  proposal_id: string;
  tool_call_id: string;
  turn_id: string;
  document_ref: string;
  tool_name: ActionProposal["toolName"];
  arguments: JsonColumn<ActionProposal["arguments"]>;
  target_ids: JsonColumn<ActionProposal["targetIds"]>;
  impact: JsonColumn<ActionProposal["impact"]>;
  document_revision: number;
  decision: "pending" | "approved" | "rejected" | "expired";
  decision_reason: string | null;
  created_at: Timestamp;
  resolved_at: NullableMutableTimestamp;
}

export interface AgentContentBlocksTable {
  block_id: string;
  attempt_id: string;
  document_ref: string;
  conversation_id: string;
  turn_id: string;
  kind: "reasoning" | "assistant";
  status: "active" | "completed" | "interrupted";
  text: string;
  created_at: Timestamp;
  updated_at: MutableTimestamp;
  completed_at: NullableMutableTimestamp;
}

export interface AgentWriteLeasesTable {
  document_ref: string;
  owner_id: string | null;
  owner_conversation_id: string | null;
  fencing_token: ColumnType<string, number, number>;
  expires_at: NullableMutableTimestamp;
  renewed_at: NullableMutableTimestamp;
  updated_at: MutableTimestamp;
}

export interface AgentContextSummariesTable {
  document_ref: string;
  conversation_id: string;
  summary_text: string;
  covered_event_cursor: ColumnType<string | null, string | null, string | null>;
  workspace_revision: number | null;
  created_at: Timestamp;
  updated_at: MutableTimestamp;
}

export interface AgentDatabase {
  agent_document_principals: AgentDocumentPrincipalsTable;
  agent_commands: AgentCommandsTable;
  agent_conversations: AgentConversationsTable;
  agent_turns: AgentTurnsTable;
  agent_events: AgentEventsTable;
  agent_content_blocks: AgentContentBlocksTable;
  agent_plan_versions: AgentPlanVersionsTable;
  agent_plan_tool_calls: AgentPlanToolCallsTable;
  agent_editor_tool_calls: AgentEditorToolCallsTable;
  agent_execution_batches: AgentExecutionBatchesTable;
  agent_execution_receipts: AgentExecutionReceiptsTable;
  agent_approval_proposals: AgentApprovalProposalsTable;
  agent_write_leases: AgentWriteLeasesTable;
  agent_context_summaries: AgentContextSummariesTable;
}

export function jsonbValue<T>(value: T): RawBuilder<T> {
  return sql<T>`${JSON.stringify(value)}::jsonb`;
}

export function createAgentDatabase(
  connectionString: string,
  options: { connectionTimeoutMs?: number } = {},
): Kysely<AgentDatabase> {
  const connectionTimeoutMs = options.connectionTimeoutMs ?? 5_000;
  if (!Number.isSafeInteger(connectionTimeoutMs) || connectionTimeoutMs < 1) {
    throw new Error("connectionTimeoutMs must be a positive safe integer.");
  }
  return new Kysely<AgentDatabase>({
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString, connectionTimeoutMillis: connectionTimeoutMs }),
    }),
  });
}
