import { Migrator, type MigrationProvider } from "kysely/migration";
import type { Kysely } from "kysely";

import type { AgentDatabase } from "./database.js";
import type { AgentConversationSettings } from "@ek-aiot/agent-protocol";
import * as initialMigration from "./migrations/001-initial.js";
import * as requireEventCorrelationMigration from "./migrations/002-require-event-correlation.js";
import * as conversationManagementMigration from "./migrations/003-conversation-management.js";
import * as streamingContentBlocksMigration from "./migrations/004-streaming-content-blocks.js";
import * as turnControlMigration from "./migrations/005-turn-control.js";
import * as publicPlansAndBudgetsMigration from "./migrations/006-public-plans-and-budgets.js";
import * as editorToolCallsMigration from "./migrations/007-editor-tool-calls.js";
import * as writeExecutionLeasesMigration from "./migrations/008-write-execution-leases.js";
import * as committedCanvasWritesMigration from "./migrations/009-committed-canvas-writes.js";
import * as actionApprovalProposalsMigration from "./migrations/010-action-approval-proposals.js";
import * as partialCompletionMigration from "./migrations/011-partial-completion.js";
import * as modelContextSummariesMigration from "./migrations/012-model-context-summaries.js";
import * as modelAttemptToolCallsMigration from "./migrations/013-model-attempt-tool-calls.js";
import * as enforceJsonbArraysMigration from "./migrations/014-enforce-jsonb-arrays.js";
import * as sequentialReadToolsMigration from "./migrations/015-sequential-read-tools.js";
import * as agentDocumentPrincipalsMigration from "./migrations/016-agent-document-principals.js";
import * as agentRetentionMigration from "./migrations/017-agent-retention.js";
import * as conversationThinkingSettingsMigration from "./migrations/018-conversation-thinking-settings.js";
import * as conversationAutonomyBudgetsMigration from "./migrations/019-conversation-autonomy-budgets.js";
import * as conversationAutonomyBudgetLimitsMigration from "./migrations/020-conversation-autonomy-budget-limits.js";

function createMigrationProvider(
  conversationSettings: Readonly<AgentConversationSettings>,
): MigrationProvider {
  return {
    async getMigrations() {
      return {
        "001_initial": initialMigration,
        "002_require_event_correlation": requireEventCorrelationMigration,
        "003_conversation_management": conversationManagementMigration,
        "004_streaming_content_blocks": streamingContentBlocksMigration,
        "005_turn_control": turnControlMigration,
        "006_public_plans_and_budgets": publicPlansAndBudgetsMigration,
        "007_editor_tool_calls": editorToolCallsMigration,
        "008_write_execution_leases": writeExecutionLeasesMigration,
        "009_committed_canvas_writes": committedCanvasWritesMigration,
        "010_action_approval_proposals": actionApprovalProposalsMigration,
        "011_partial_completion": partialCompletionMigration,
        "012_model_context_summaries": modelContextSummariesMigration,
        "013_model_attempt_tool_calls": modelAttemptToolCallsMigration,
        "014_enforce_jsonb_arrays": enforceJsonbArraysMigration,
        "015_sequential_read_tools": sequentialReadToolsMigration,
        "016_agent_document_principals": agentDocumentPrincipalsMigration,
        "017_agent_retention": agentRetentionMigration,
        "018_conversation_thinking_settings": {
          up: (database) =>
            conversationThinkingSettingsMigration.up(database, conversationSettings),
          down: conversationThinkingSettingsMigration.down,
        },
        "019_conversation_autonomy_budgets": conversationAutonomyBudgetsMigration,
        "020_conversation_autonomy_budget_limits": conversationAutonomyBudgetLimitsMigration,
      };
    },
  };
}

export async function migrateAgentDatabase(
  database: Kysely<AgentDatabase>,
  conversationSettings: Readonly<AgentConversationSettings> = {
    thinkingMode: "enabled",
    reasoningEffort: "high",
  },
): Promise<void> {
  const result = await new Migrator({
    db: database,
    provider: createMigrationProvider(conversationSettings),
  }).migrateToLatest();
  if (result.error) throw result.error;
}
