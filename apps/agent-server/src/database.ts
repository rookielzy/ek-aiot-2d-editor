import { Kysely, PostgresDialect, type ColumnType, type Generated } from "kysely";
import { Pool } from "pg";

import type { AgentCommand, AgentCommandAcceptance, AgentEvent } from "@ek-aiot/agent-protocol";

type Timestamp = ColumnType<Date, Date, never>;
type MutableTimestamp = ColumnType<Date, Date, Date>;
type NullableMutableTimestamp = ColumnType<Date | null, Date | null, Date | null>;
type JsonColumn<T> = ColumnType<T, T, T>;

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
    | "awaiting_continue"
    | "completed"
    | "stopped"
    | "failed";
  generation: number;
  created_at: Timestamp;
}

export interface AgentEventsTable {
  cursor: Generated<string>;
  event_id: string;
  event_type: AgentEvent["eventType"];
  document_ref: string;
  conversation_id: string;
  turn_id: string | null;
  occurred_at: Timestamp;
  causation_id: string;
  correlation_id: string;
  payload: JsonColumn<Record<string, unknown>>;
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

export interface AgentDatabase {
  agent_commands: AgentCommandsTable;
  agent_conversations: AgentConversationsTable;
  agent_turns: AgentTurnsTable;
  agent_events: AgentEventsTable;
  agent_content_blocks: AgentContentBlocksTable;
}

export function createAgentDatabase(connectionString: string): Kysely<AgentDatabase> {
  return new Kysely<AgentDatabase>({
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString }),
    }),
  });
}
