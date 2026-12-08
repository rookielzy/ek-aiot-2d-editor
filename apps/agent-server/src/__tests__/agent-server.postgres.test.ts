import { createUuid } from "@ek-aiot/uuid";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";

import { sql, type Kysely } from "kysely";
import { PgBoss } from "pg-boss";
import type {
  ActionProposal,
  AgentEditorToolResult,
  AgentExecutionReceipt,
} from "@ek-aiot/agent-protocol";

import {
  createPostgresAgentApplication,
  type CreatePostgresAgentApplicationOptions,
} from "../application.js";
import { AgentDocumentAccessDeniedError, type AgentPrincipal } from "../authorization.js";
import { createAgentDatabase, type AgentDatabase, type AgentTurnsTable } from "../database.js";
import { migrateAgentDatabase } from "../migrate.js";
import { AgentModelError } from "../model-error.js";
import type { ModelContextProjection } from "../model-context.js";
import {
  AGENT_RETENTION_QUEUE,
  ensureAgentRetentionQueue,
  runAgentRetentionCleanup,
  scheduleAgentRetentionCleanup,
} from "../retention.js";
import {
  resolveTrustedProxyAgentPrincipal as resolvePrincipal,
  TRUSTED_AGENT_PRINCIPAL_HEADER as PRINCIPAL_HEADER,
} from "../request-principal.js";
import { createAgentServer } from "../server.js";
import {
  down as relaxEventCorrelation,
  up as requireEventCorrelation,
} from "../migrations/002-require-event-correlation.js";
import {
  down as rollbackConversationManagement,
  up as applyConversationManagement,
} from "../migrations/003-conversation-management.js";
import {
  down as relaxJsonbArrayConstraints,
  up as enforceJsonbArrays,
} from "../migrations/014-enforce-jsonb-arrays.js";
import {
  down as rollbackConversationThinkingSettings,
  up as applyConversationThinkingSettings,
} from "../migrations/018-conversation-thinking-settings.js";
import {
  createPgBossTurnWakeupPublisher,
  ensureTurnWakeupQueue,
  recoverActiveTurnWakeups,
  startPgBossTurnWorker,
  TURN_WAKEUP_QUEUE,
} from "../turn-wakeup-queue.js";
import {
  createFakeAgentModel,
  createScriptedAgentModel,
  createTurnWorker,
  type AgentModelResult,
} from "../turn-worker.js";

const describeDatabase = process.env.AGENT_SERVER_DATABASE_TESTS === "1" ? describe : describe.skip;
const PRINCIPAL_A: AgentPrincipal = { id: "user-a" };
const PRINCIPAL_B: AgentPrincipal = { id: "user-b" };

describeDatabase("Agent server PostgreSQL application", () => {
  let container: StartedPostgreSqlContainer;
  let database: Kysely<AgentDatabase>;
  let boss: PgBoss;
  let turnWakeupPublisher: ReturnType<typeof createPgBossTurnWakeupPublisher>;

  const createApplication = (
    options: Omit<CreatePostgresAgentApplicationOptions, "turnWakeupPublisher"> = {},
  ) =>
    createPostgresAgentApplication(database, {
      defaultPrincipal: PRINCIPAL_A,
      ...options,
      turnWakeupPublisher,
    });

  const createConversation = async (
    application: ReturnType<typeof createApplication>,
    conversationId: string,
    documentRef = "document-1",
  ) => {
    await application.execute({
      protocolVersion: 1,
      commandId: `create-${conversationId}`,
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
  };

  const createRetentionTurn = async (
    documentRef: string,
    status: AgentTurnsTable["status"],
    terminalAt: Date | null,
  ): Promise<string> => {
    const conversationId = `${documentRef}-conversation`;
    const application = createApplication({ clock: () => terminalAt ?? new Date() });
    await createConversation(application, conversationId, documentRef);
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: `${documentRef}-turn-start`,
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "retention fixture" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    await database
      .updateTable("agent_turns")
      .set({ status, terminal_at: terminalAt })
      .where("turn_id", "=", acceptance.turnId)
      .executeTakeFirstOrThrow();
    return acceptance.turnId;
  };

  beforeAll(async () => {
    const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
    container = await new PostgreSqlContainer("postgres:16.4-alpine").start();
    database = createAgentDatabase(container.getConnectionUri());
    await migrateAgentDatabase(database);
    boss = new PgBoss(container.getConnectionUri());
    await boss.start();
    await ensureTurnWakeupQueue(boss);
    turnWakeupPublisher = createPgBossTurnWakeupPublisher(boss);
  }, 120_000);

  afterAll(async () => {
    await boss?.stop({ graceful: true, timeout: 10_000 });
    await database?.destroy();
    await container?.stop();
  });

  beforeEach(async () => {
    await boss.deleteAllJobs(TURN_WAKEUP_QUEUE);
    await database.deleteFrom("agent_context_summaries").execute();
    await database.deleteFrom("agent_approval_proposals").execute();
    await database.deleteFrom("agent_execution_receipts").execute();
    await database.deleteFrom("agent_execution_batches").execute();
    await database.deleteFrom("agent_write_leases").execute();
    await database.deleteFrom("agent_events").execute();
    await database.deleteFrom("agent_content_blocks").execute();
    await database.deleteFrom("agent_plan_tool_calls").execute();
    await database.deleteFrom("agent_plan_versions").execute();
    await database.deleteFrom("agent_turns").execute();
    await database.deleteFrom("agent_conversations").execute();
    await database.deleteFrom("agent_commands").execute();
    await database.deleteFrom("agent_document_principals").execute();
  });

  it("persists v2 conversation settings, snapshots turns, and rejects active-turn updates", async () => {
    const application = createApplication({
      protocolVersion: 2,
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "max" },
    });
    await application.execute({
      protocolVersion: 2,
      commandId: "create-thinking-conversation",
      commandType: "conversation.create",
      documentRef: "document-thinking",
      conversationId: "conversation-thinking",
      payload: {},
    });

    const createdEvents = await application.listEvents("document-thinking");
    expect(createdEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          protocolVersion: 2,
          eventType: "conversation.created",
          payload: {
            title: "新会话",
            settings: { thinkingMode: "enabled", reasoningEffort: "max" },
          },
        }),
      ]),
    );

    const updateCommand = {
      protocolVersion: 2 as const,
      commandId: "update-thinking-conversation",
      commandType: "conversation.settings.update" as const,
      documentRef: "document-thinking",
      conversationId: "conversation-thinking",
      payload: { thinkingMode: "disabled" as const, reasoningEffort: "max" as const },
    };
    await expect(application.execute(updateCommand)).resolves.toMatchObject({
      status: "accepted",
    });
    await expect(application.execute(updateCommand)).resolves.toMatchObject({
      status: "duplicate",
    });
    await expect(
      application.execute({
        ...updateCommand,
        payload: { thinkingMode: "enabled", reasoningEffort: "max" },
      }),
    ).resolves.toMatchObject({ status: "rejected" });

    const turnAcceptance = await application.execute({
      protocolVersion: 2,
      commandId: "start-thinking-turn",
      commandType: "turn.start",
      documentRef: "document-thinking",
      conversationId: "conversation-thinking",
      payload: { content: "Complete without reasoning." },
    });
    expect(turnAcceptance.turnId).toBeDefined();
    await expect(
      application.execute({
        protocolVersion: 2,
        commandId: "update-during-thinking-turn",
        commandType: "conversation.settings.update",
        documentRef: "document-thinking",
        conversationId: "conversation-thinking",
        payload: { thinkingMode: "enabled", reasoningEffort: "low" },
      }),
    ).resolves.toMatchObject({ status: "rejected" });

    const persisted = await sql<{
      thinking_mode: string;
      reasoning_effort: string;
      settings_events: number;
      write_leases: number;
      turn_thinking_mode: string;
      turn_reasoning_effort: string;
    }>`
      select conversation.thinking_mode,
             conversation.reasoning_effort,
             (
               select count(*)::integer from agent_events
               where document_ref = 'document-thinking'
                 and event_type = 'conversation.settings_updated'
             ) as settings_events,
             (
               select count(*)::integer from agent_write_leases
               where document_ref = 'document-thinking'
             ) as write_leases,
             turn.thinking_mode as turn_thinking_mode,
             turn.reasoning_effort as turn_reasoning_effort
      from agent_conversations as conversation
      join agent_turns as turn on turn.conversation_id = conversation.conversation_id
      where conversation.document_ref = 'document-thinking'
    `.execute(database);
    expect(persisted.rows[0]).toEqual({
      thinking_mode: "disabled",
      reasoning_effort: "max",
      settings_events: 1,
      write_leases: 0,
      turn_thinking_mode: "disabled",
      turn_reasoning_effort: "max",
    });

    const modelInputs: Array<{ thinkingMode: string; reasoningEffort: string }> = [];
    const worker = createTurnWorker(
      database,
      createFakeAgentModel(async ({ thinkingSettings }, stream) => {
        modelInputs.push(thinkingSettings);
        await stream.emit({ kind: "assistant", text: "Done." });
        return { status: "completed", reply: "Done." };
      }),
      { protocolVersion: 2 },
    );
    await worker.processTurn(turnAcceptance.turnId!);
    expect(modelInputs).toEqual([{ thinkingMode: "disabled", reasoningEffort: "max" }]);
  });

  it("keeps one turn snapshot through retry, tool continuation, and a fresh Worker", async () => {
    const documentRef = "document-frozen-turn-settings";
    const conversationId = "conversation-frozen-turn-settings";
    const application = createApplication({
      protocolVersion: 2,
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "low" },
    });
    await application.execute({
      protocolVersion: 2,
      commandId: "create-frozen-turn-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const oldTurn = await application.execute({
      protocolVersion: 2,
      commandId: "start-frozen-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "Inspect the workspace, then answer." },
    });
    if (!oldTurn.turnId) throw new Error("Expected turn.start to return a turnId.");

    const observedSettings: Array<{ thinkingMode: string; reasoningEffort: string }> = [];
    let generation = 0;
    const retryingWorker = createTurnWorker(
      database,
      createFakeAgentModel((input) => {
        observedSettings.push(input.thinkingSettings);
        generation += 1;
        if (generation === 1) {
          throw new AgentModelError(
            "model_service_unavailable",
            "The model service is temporarily unavailable.",
            true,
          );
        }
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-frozen-summary",
              name: "workspace.get_summary",
              arguments: {},
            },
          ],
        };
      }),
      {
        protocolVersion: 2,
        maxModelAttempts: 2,
        sleep: async () => undefined,
        editorToolCallId: () => "internal-frozen-summary",
      },
    );
    await expect(retryingWorker.processTurn(oldTurn.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    expect(observedSettings).toEqual([
      { thinkingMode: "enabled", reasoningEffort: "low" },
      { thinkingMode: "enabled", reasoningEffort: "low" },
    ]);

    await database
      .updateTable("agent_conversations")
      .set({ thinking_mode: "disabled", reasoning_effort: "max" })
      .where("document_ref", "=", documentRef)
      .where("conversation_id", "=", conversationId)
      .executeTakeFirstOrThrow();
    await application.execute({
      protocolVersion: 2,
      commandId: "complete-frozen-summary",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: oldTurn.turnId,
        result: {
          toolCallId: "internal-frozen-summary",
          name: "workspace.get_summary",
          status: "noop",
          summary: "The workspace contains one title.",
          data: {
            documentRevision: 4,
            snapshotRevision: 4,
            nodeCount: 1,
            selectedCount: 0,
            materialCount: 0,
          },
        },
      },
    });

    const freshWorkerGenerate = vi.fn(async (input, stream) => {
      observedSettings.push(input.thinkingSettings);
      await stream.emit({ kind: "assistant" as const, text: "The workspace is ready." });
      return { status: "completed" as const, reply: "The workspace is ready." };
    });
    const freshWorker = createTurnWorker(database, createFakeAgentModel(freshWorkerGenerate), {
      protocolVersion: 2,
    });
    await expect(freshWorker.processTurn(oldTurn.turnId)).resolves.toEqual({
      status: "completed",
    });
    await expect(freshWorker.processTurn(oldTurn.turnId)).resolves.toEqual({
      status: "already_terminal",
    });
    expect(freshWorkerGenerate).toHaveBeenCalledOnce();
    expect(observedSettings).toEqual([
      { thinkingMode: "enabled", reasoningEffort: "low" },
      { thinkingMode: "enabled", reasoningEffort: "low" },
      { thinkingMode: "enabled", reasoningEffort: "low" },
    ]);

    const newTurn = await application.execute({
      protocolVersion: 2,
      commandId: "start-new-settings-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "Answer without thinking." },
    });
    if (!newTurn.turnId) throw new Error("Expected the new turn to be accepted.");
    const newTurnSettings: Array<{ thinkingMode: string; reasoningEffort: string }> = [];
    await expect(
      createTurnWorker(
        database,
        createFakeAgentModel(async (input, stream) => {
          newTurnSettings.push(input.thinkingSettings);
          await stream.emit({ kind: "assistant", text: "Done." });
          return { status: "completed", reply: "Done." };
        }),
        { protocolVersion: 2 },
      ).processTurn(newTurn.turnId),
    ).resolves.toEqual({ status: "completed" });
    expect(newTurnSettings).toEqual([{ thinkingMode: "disabled", reasoningEffort: "max" }]);
  });

  it("orders concurrent settings updates by the durable event stream", async () => {
    const firstApplication = createApplication({ protocolVersion: 2 });
    const secondApplication = createApplication({ protocolVersion: 2 });
    await firstApplication.execute({
      protocolVersion: 2,
      commandId: "create-concurrent-settings",
      commandType: "conversation.create",
      documentRef: "document-concurrent-settings",
      conversationId: "conversation-concurrent-settings",
      payload: {},
    });
    const updates = [
      {
        protocolVersion: 2 as const,
        commandId: "concurrent-settings-low",
        commandType: "conversation.settings.update" as const,
        documentRef: "document-concurrent-settings",
        conversationId: "conversation-concurrent-settings",
        payload: { thinkingMode: "enabled" as const, reasoningEffort: "low" as const },
      },
      {
        protocolVersion: 2 as const,
        commandId: "concurrent-settings-disabled",
        commandType: "conversation.settings.update" as const,
        documentRef: "document-concurrent-settings",
        conversationId: "conversation-concurrent-settings",
        payload: { thinkingMode: "disabled" as const, reasoningEffort: "max" as const },
      },
    ];

    const acceptances = await Promise.all([
      firstApplication.execute(updates[0]),
      secondApplication.execute(updates[1]),
    ]);
    expect(acceptances.map((acceptance) => acceptance.status)).toEqual(["accepted", "accepted"]);

    const settingsEvents = (
      await firstApplication.listEvents("document-concurrent-settings")
    ).filter((event) => event.eventType === "conversation.settings_updated");
    expect(settingsEvents).toHaveLength(2);
    const replayedSettings = settingsEvents.reduce((_, event) => event.payload, {
      thinkingMode: "enabled",
      reasoningEffort: "high",
    } as {
      thinkingMode: "enabled" | "disabled";
      reasoningEffort: "low" | "high" | "max";
    });
    const persisted = await database
      .selectFrom("agent_conversations")
      .select(["thinking_mode", "reasoning_effort"])
      .where("document_ref", "=", "document-concurrent-settings")
      .where("conversation_id", "=", "conversation-concurrent-settings")
      .executeTakeFirstOrThrow();
    expect(persisted).toEqual({
      thinking_mode: replayedSettings.thinkingMode,
      reasoning_effort: replayedSettings.reasoningEffort,
    });
  });

  it("serializes a settings update with a concurrent turn start", async () => {
    const settingsApplication = createApplication({ protocolVersion: 2 });
    const turnApplication = createApplication({ protocolVersion: 2 });
    await settingsApplication.execute({
      protocolVersion: 2,
      commandId: "create-settings-turn-race",
      commandType: "conversation.create",
      documentRef: "document-settings-turn-race",
      conversationId: "conversation-settings-turn-race",
      payload: {},
    });

    const [settingsAcceptance, turnAcceptance] = await Promise.all([
      settingsApplication.execute({
        protocolVersion: 2,
        commandId: "update-settings-turn-race",
        commandType: "conversation.settings.update",
        documentRef: "document-settings-turn-race",
        conversationId: "conversation-settings-turn-race",
        payload: { thinkingMode: "disabled", reasoningEffort: "max" },
      }),
      turnApplication.execute({
        protocolVersion: 2,
        commandId: "start-settings-turn-race",
        commandType: "turn.start",
        documentRef: "document-settings-turn-race",
        conversationId: "conversation-settings-turn-race",
        payload: { content: "Use one settings snapshot." },
      }),
    ]);
    expect(turnAcceptance).toMatchObject({ status: "accepted", turnId: expect.any(String) });

    const turn = await database
      .selectFrom("agent_turns")
      .select(["thinking_mode", "reasoning_effort"])
      .where("turn_id", "=", turnAcceptance.turnId!)
      .executeTakeFirstOrThrow();
    const settingsEvents = (
      await settingsApplication.listEvents("document-settings-turn-race")
    ).filter((event) => event.eventType === "conversation.settings_updated");
    if (settingsAcceptance.status === "accepted") {
      expect(turn).toEqual({ thinking_mode: "disabled", reasoning_effort: "max" });
      expect(settingsEvents).toHaveLength(1);
    } else {
      expect(settingsAcceptance).toMatchObject({
        status: "rejected",
        reason: "Agent conversation has an active turn.",
        turnId: turnAcceptance.turnId,
      });
      expect(turn).toEqual({ thinking_mode: "enabled", reasoning_effort: "high" });
      expect(settingsEvents).toHaveLength(0);
    }
  });

  it("backfills legacy conversations and created events with deployment thinking defaults", async () => {
    await rollbackConversationThinkingSettings(database);
    let migrationApplied = false;
    try {
      const createdAt = new Date("2026-08-31T00:00:00.000Z");
      await sql`
        insert into agent_conversations (
          document_ref, conversation_id, title, title_source, state,
          last_used_at, created_at, updated_at, deleted_at
        ) values (
          'legacy-document', 'legacy-conversation', 'Legacy', 'manual', 'active',
          ${createdAt}, ${createdAt}, ${createdAt}, null
        )
      `.execute(database);
      await sql`
        insert into agent_events (
          event_id, event_type, document_ref, conversation_id, turn_id, batch_id,
          occurred_at, causation_id, correlation_id, payload
        ) values (
          'legacy-created', 'conversation.created', 'legacy-document', 'legacy-conversation',
          null, null, ${createdAt}, 'legacy-command', 'legacy-conversation',
          ${JSON.stringify({ title: "Legacy" })}::jsonb
        )
      `.execute(database);

      await applyConversationThinkingSettings(database, {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      });
      migrationApplied = true;

      const migrated = await sql<{
        thinking_mode: string;
        reasoning_effort: string;
        payload: { title: string; settings: { thinkingMode: string; reasoningEffort: string } };
      }>`
          select conversation.thinking_mode,
                 conversation.reasoning_effort,
                 event.payload
          from agent_conversations as conversation
          join agent_events as event using (document_ref, conversation_id)
          where conversation.document_ref = 'legacy-document'
        `.execute(database);
      expect(migrated.rows[0]).toEqual({
        thinking_mode: "disabled",
        reasoning_effort: "max",
        payload: {
          title: "Legacy",
          settings: { thinkingMode: "disabled", reasoningEffort: "max" },
        },
      });
    } finally {
      if (!migrationApplied) {
        await applyConversationThinkingSettings(database, {
          thinkingMode: "enabled",
          reasoningEffort: "high",
        });
      }
    }
  });

  it("atomically claims one unowned document for exactly one Agent principal", async () => {
    const firstApplication = createApplication();
    const secondApplication = createApplication();

    const results = await Promise.allSettled([
      firstApplication.execute(
        {
          protocolVersion: 1,
          commandId: "claim-user-a",
          commandType: "conversation.create",
          documentRef: "document-claim-race",
          conversationId: "conversation-user-a",
          payload: {},
        },
        PRINCIPAL_A,
      ),
      secondApplication.execute(
        {
          protocolVersion: 1,
          commandId: "claim-user-b",
          commandType: "conversation.create",
          documentRef: "document-claim-race",
          conversationId: "conversation-user-b",
          payload: {},
        },
        PRINCIPAL_B,
      ),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(fulfilled[0]).toMatchObject({ value: { status: "accepted" } });
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ reason: expect.any(AgentDocumentAccessDeniedError) });

    const owner = await database
      .selectFrom("agent_document_principals")
      .select("principal_id")
      .where("document_ref", "=", "document-claim-race")
      .executeTakeFirstOrThrow();
    const winningPrincipal = owner.principal_id === PRINCIPAL_A.id ? PRINCIPAL_A : PRINCIPAL_B;
    await expect(
      firstApplication.execute(
        {
          protocolVersion: 1,
          commandId: "repeat-winning-claim",
          commandType: "conversation.create",
          documentRef: "document-claim-race",
          conversationId: "conversation-winner-second",
          payload: {},
        },
        winningPrincipal,
      ),
    ).resolves.toMatchObject({ status: "accepted" });
    await expect(
      database
        .selectFrom("agent_document_principals")
        .selectAll()
        .where("document_ref", "=", "document-claim-race")
        .execute(),
    ).resolves.toHaveLength(1);
  });

  it("preserves ownership across application restart and cursor recovery", async () => {
    const application = createApplication();
    await application.execute(
      {
        protocolVersion: 1,
        commandId: "create-owned-before-restart",
        commandType: "conversation.create",
        documentRef: "document-owned-restart",
        conversationId: "conversation-owned-restart",
        payload: {},
      },
      PRINCIPAL_A,
    );
    const beforeRestart = await application.listEvents(
      "document-owned-restart",
      undefined,
      PRINCIPAL_A,
    );
    const firstCursor = beforeRestart[0]?.cursor;
    expect(firstCursor).toEqual(expect.any(String));

    const restartedApplication = createApplication();
    await expect(
      restartedApplication.execute(
        {
          protocolVersion: 1,
          commandId: "rename-owned-after-restart",
          commandType: "conversation.rename",
          documentRef: "document-owned-restart",
          conversationId: "conversation-owned-restart",
          payload: { title: "恢复后的会话" },
        },
        PRINCIPAL_A,
      ),
    ).resolves.toMatchObject({ status: "accepted" });
    await expect(
      restartedApplication.listEvents("document-owned-restart", firstCursor, PRINCIPAL_A),
    ).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ cursor: expect.any(String) })]),
    );
    await expect(
      restartedApplication.listEvents("document-owned-restart", undefined, PRINCIPAL_B),
    ).rejects.toBeInstanceOf(AgentDocumentAccessDeniedError);
  });

  it("does not recover or process a turn whose persistent ownership is missing", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-unowned-recovery",
      commandType: "conversation.create",
      documentRef: "document-unowned-recovery",
      conversationId: "conversation-unowned-recovery",
      payload: {},
    });
    const turn = await application.execute({
      protocolVersion: 1,
      commandId: "start-unowned-recovery",
      commandType: "turn.start",
      documentRef: "document-unowned-recovery",
      conversationId: "conversation-unowned-recovery",
      payload: { content: "不应恢复这个回合" },
    });
    if (!turn.turnId) throw new Error("Expected turn.start to return a turnId.");
    await boss.deleteAllJobs(TURN_WAKEUP_QUEUE);
    await database
      .deleteFrom("agent_document_principals")
      .where("document_ref", "=", "document-unowned-recovery")
      .execute();
    const modelCall = vi.fn(() => ({ status: "completed" as const, reply: "不应调用" }));
    const worker = createTurnWorker(database, createFakeAgentModel(modelCall));

    await expect(recoverActiveTurnWakeups(database, turnWakeupPublisher)).resolves.toBe(0);
    await expect(worker.processTurn(turn.turnId)).rejects.toBeInstanceOf(
      AgentDocumentAccessDeniedError,
    );
    expect(modelCall).not.toHaveBeenCalled();
  });

  it("denies another principal's commands and event subscription without revealing state", async () => {
    const application = createApplication();
    const server = createAgentServer({ application, resolvePrincipal });
    const ownerHeaders = { [PRINCIPAL_HEADER]: PRINCIPAL_A.id };
    const otherHeaders = { [PRINCIPAL_HEADER]: PRINCIPAL_B.id };
    const payload = {
      protocolVersion: 1,
      commandId: "create-private-conversation",
      commandType: "conversation.create",
      documentRef: "document-private",
      conversationId: "conversation-private",
      payload: {},
    };

    const ownerCommand = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: ownerHeaders,
      payload,
    });
    const otherCommand = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: otherHeaders,
      payload: { ...payload, commandId: "cross-user-command" },
    });
    const otherEvents = await server.inject({
      method: "GET",
      url: "/v1/events?documentRef=document-private",
      headers: otherHeaders,
    });
    const unownedEvents = await server.inject({
      method: "GET",
      url: "/v1/events?documentRef=document-never-claimed",
      headers: otherHeaders,
    });

    expect(ownerCommand.statusCode).toBe(202);
    expect(otherCommand.statusCode).toBe(404);
    expect(otherEvents.statusCode).toBe(404);
    expect(unownedEvents.statusCode).toBe(404);
    expect(otherCommand.json()).toEqual({ error: "Agent resource is unavailable." });
    expect(otherEvents.json()).toEqual(otherCommand.json());
    expect(unownedEvents.json()).toEqual(otherCommand.json());
    await server.close();
  });

  it("atomically creates a conversation and queues its first user message in cursor order", async () => {
    const application = createApplication();

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "command-create-1",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: {},
      }),
    ).resolves.toMatchObject({ status: "accepted", conversationId: "conversation-default" });
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "command-turn-1",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: { content: "把标题改成设备总览" },
      }),
    ).resolves.toMatchObject({
      status: "accepted",
      conversationId: "conversation-default",
      turnId: expect.any(String),
      messageId: expect.any(String),
    });

    const events = await application.listEvents("document-1");
    expect(events.map((event) => event.eventType)).toEqual([
      "conversation.created",
      "conversation.selected",
      "conversation.selected",
      "conversation.title_updated",
      "user_message.created",
      "turn.queued",
    ]);
    const cursors = events.map((event) => BigInt(event.cursor.replace("postgres:", "")));
    expect(cursors[1]).toBeGreaterThan(cursors[0] as bigint);
    expect(cursors[2]).toBeGreaterThan(cursors[1] as bigint);
    expect(await application.listEvents("document-1", events[0]?.cursor)).toEqual(events.slice(1));
    expect(await database.selectFrom("agent_conversations").selectAll().execute()).toHaveLength(1);
    const turns = await database
      .selectFrom("agent_turns")
      .select(["turn_id", "pending_plan_tool_calls"])
      .execute();
    expect(turns).toEqual([
      {
        turn_id: expect.any(String),
        pending_plan_tool_calls: [],
      },
    ]);
    await expect(boss.findJobs(TURN_WAKEUP_QUEUE, { queued: true })).resolves.toMatchObject([
      { data: { turnId: expect.any(String) } },
    ]);
  });

  it("completes an Agent turn through Fastify, PostgreSQL, pg-boss, and a scripted fake model", async () => {
    const application = createApplication();
    const server = createAgentServer({
      application,
      eventPollIntervalMs: 10,
      resolvePrincipal,
    });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        {
          status: "completed",
          reasoning: "先读取工作区，再说明结果。",
          reply: "当前画布已经可以继续编辑。",
        },
      ]),
      { attemptId: () => "attempt-mvp-http" },
    );
    const workId = await startPgBossTurnWorker(boss, worker);
    const eventsController = new AbortController();
    let eventsReader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      const createResponse = await fetch(`${address}/v1/commands`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [PRINCIPAL_HEADER]: PRINCIPAL_A.id,
        },
        body: JSON.stringify({
          protocolVersion: 1,
          commandId: "mvp-http-create",
          commandType: "conversation.create",
          documentRef: "document-mvp-http",
          conversationId: "conversation-mvp-http",
          payload: {},
        }),
      });
      expect(createResponse.status).toBe(202);

      const turnResponse = await fetch(`${address}/v1/commands`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [PRINCIPAL_HEADER]: PRINCIPAL_A.id,
        },
        body: JSON.stringify({
          protocolVersion: 1,
          commandId: "mvp-http-turn",
          commandType: "turn.start",
          documentRef: "document-mvp-http",
          conversationId: "conversation-mvp-http",
          payload: { content: "说明当前画布状态" },
        }),
      });
      expect(turnResponse.status).toBe(202);
      const turnAcceptance = (await turnResponse.json()) as { turnId?: string };
      expect(turnAcceptance.turnId).toEqual(expect.any(String));

      await vi.waitFor(
        async () => {
          await expect(
            database
              .selectFrom("agent_turns")
              .select("status")
              .where("turn_id", "=", turnAcceptance.turnId as string)
              .executeTakeFirstOrThrow(),
          ).resolves.toEqual({ status: "completed" });
        },
        { timeout: 10_000, interval: 100 },
      );

      const eventsResponse = await fetch(`${address}/v1/events?documentRef=document-mvp-http`, {
        headers: { [PRINCIPAL_HEADER]: PRINCIPAL_A.id },
        signal: eventsController.signal,
      });
      expect(eventsResponse.status).toBe(200);
      eventsReader = eventsResponse.body?.getReader();
      if (!eventsReader) throw new Error("Expected an SSE response body.");
      const decoder = new TextDecoder();
      let stream = "";
      while (!stream.includes("event: agent-caught-up")) {
        const chunk = await eventsReader.read();
        if (chunk.done) break;
        stream += decoder.decode(chunk.value, { stream: true });
      }

      expect(stream).toContain('"eventType":"turn.completed"');
      expect(stream).toContain('"kind":"reasoning","text":"先读取工作区，再说明结果。"');
      expect(stream).toContain('"kind":"assistant","text":"当前画布已经可以继续编辑。"');
    } finally {
      eventsController.abort();
      await eventsReader?.cancel().catch(() => undefined);
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: workId, wait: true });
      await server.close();
    }
  });

  it("grants only one write execution lease across concurrent application instances", async () => {
    const firstApplication = createApplication();
    const secondApplication = createApplication();
    await createConversation(firstApplication, "conversation-1");
    await createConversation(firstApplication, "conversation-2");

    const results = await Promise.all([
      firstApplication.execute({
        protocolVersion: 1,
        commandId: "acquire-owner-1",
        commandType: "write_lease.acquire",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { ownerId: "owner-1" },
      }),
      secondApplication.execute({
        protocolVersion: 1,
        commandId: "acquire-owner-2",
        commandType: "write_lease.acquire",
        documentRef: "document-1",
        conversationId: "conversation-2",
        payload: { ownerId: "owner-2" },
      }),
    ]);

    const accepted = results.find((result) => result.status === "accepted");
    const rejected = results.find((result) => result.status === "rejected");
    expect(results.map((result) => result.status).sort()).toEqual(["accepted", "rejected"]);
    expect(accepted?.writeLease).toMatchObject({
      ownerId: expect.stringMatching(/^owner-[12]$/),
      fencingToken: 1,
    });
    expect(rejected).toMatchObject({
      outcome: "rejected",
      reason: expect.stringMatching(/write execution lease/i),
      writeLease: accepted?.writeLease,
    });
    expect(
      (await firstApplication.listEvents("document-1")).filter(
        (event) => event.eventType === "write_lease.acquired",
      ),
    ).toHaveLength(1);
  });

  it("renews only for the current owner and preserves the fencing token", async () => {
    const ownerApplication = createApplication();
    const competitorApplication = createApplication();
    await createConversation(ownerApplication, "conversation-1");
    await createConversation(competitorApplication, "conversation-2");
    const acquired = await ownerApplication.execute({
      protocolVersion: 1,
      commandId: "acquire-owner-1",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { ownerId: "owner-1" },
    });
    const fencingToken = acquired.writeLease?.fencingToken;
    expect(fencingToken).toBe(1);

    const [renewed, competitor] = await Promise.all([
      ownerApplication.execute({
        protocolVersion: 1,
        commandId: "renew-owner-1",
        commandType: "write_lease.renew",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { ownerId: "owner-1", fencingToken: fencingToken as number },
      }),
      competitorApplication.execute({
        protocolVersion: 1,
        commandId: "renew-owner-2",
        commandType: "write_lease.renew",
        documentRef: "document-1",
        conversationId: "conversation-2",
        payload: { ownerId: "owner-2", fencingToken: fencingToken as number },
      }),
    ]);

    expect(renewed).toMatchObject({
      status: "accepted",
      writeLease: { ownerId: "owner-1", fencingToken },
    });
    expect(competitor).toMatchObject({
      status: "rejected",
      writeLease: { ownerId: "owner-1", fencingToken },
    });
    expect(
      (await ownerApplication.listEvents("document-1")).filter(
        (event) => event.eventType === "write_lease.renewed",
      ),
    ).toHaveLength(1);
  });

  it("resumes a write-blocked turn and injects the current fencing token", async () => {
    const application = createApplication();
    const documentRef = "document-write-resume";
    const conversationId = "conversation-write-resume";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-write-resume-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const turn = await application.execute({
      protocolVersion: 1,
      commandId: "start-write-resume-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "移动标题" },
    });
    if (!turn.turnId) throw new Error("Expected turn.start to return a turnId.");
    const modelCall: AgentModelResult = {
      status: "continue",
      toolCalls: [
        {
          toolCallId: "provider-write-resume",
          name: "nodes.move",
          arguments: {
            targetIds: ["title-1"],
            delta: { x: 20, y: 0 },
            expectedRevision: 7,
            fencingToken: 999,
          },
        },
      ],
    };
    const worker = createTurnWorker(database, createScriptedAgentModel([modelCall, modelCall]), {
      editorToolCallId: () => "internal-write-resume",
    });

    await expect(worker.processTurn(turn.turnId)).resolves.toEqual({
      status: "awaiting_write_lease",
    });
    const lease = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-write-resume-owner",
      commandType: "write_lease.acquire",
      documentRef,
      conversationId,
      payload: { ownerId: "editor-write-resume" },
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turn.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "queued" });
    await expect(worker.processTurn(turn.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });

    const request = (await application.listEvents(documentRef)).find(
      (event) => event.eventType === "tool_call.requested",
    );
    expect(request).toMatchObject({
      payload: {
        toolCall: {
          name: "nodes.move",
          arguments: { fencingToken: lease.writeLease?.fencingToken },
        },
      },
    });
  });

  it("resumes an existing write-blocked turn when its lease is renewed", async () => {
    const application = createApplication();
    const documentRef = "document-write-renew-resume";
    const conversationId = "conversation-write-renew-resume";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-write-renew-resume-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const lease = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-write-renew-resume-owner",
      commandType: "write_lease.acquire",
      documentRef,
      conversationId,
      payload: { ownerId: "editor-write-renew-resume" },
    });
    const turn = await application.execute({
      protocolVersion: 1,
      commandId: "start-write-renew-resume-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "移动标题" },
    });
    if (!turn.turnId || !lease.writeLease) throw new Error("Expected a turn and write lease.");
    await database
      .updateTable("agent_turns")
      .set({ status: "awaiting_write_lease" })
      .where("turn_id", "=", turn.turnId)
      .executeTakeFirstOrThrow();

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "renew-write-renew-resume-owner",
        commandType: "write_lease.renew",
        documentRef,
        conversationId,
        payload: {
          ownerId: lease.writeLease.ownerId,
          fencingToken: lease.writeLease.fencingToken,
        },
      }),
    ).resolves.toMatchObject({ status: "accepted" });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turn.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "queued" });
  });

  it("releases and reacquires a lease with a higher fencing token", async () => {
    const application = createApplication();
    await createConversation(application, "conversation-1");
    await createConversation(application, "conversation-2");
    const acquireCommand = {
      protocolVersion: 1,
      commandId: "acquire-owner-1",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { ownerId: "owner-1" },
    } as const;
    const acquired = await application.execute(acquireCommand);
    await expect(application.execute(acquireCommand)).resolves.toMatchObject({
      status: "duplicate",
      writeLease: acquired.writeLease,
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "release-owner-1",
        commandType: "write_lease.release",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {
          ownerId: "owner-1",
          fencingToken: acquired.writeLease?.fencingToken as number,
        },
      }),
    ).resolves.toMatchObject({ status: "accepted" });
    const reacquired = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-owner-2",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-2",
      payload: { ownerId: "owner-2" },
    });

    expect(reacquired).toMatchObject({
      status: "accepted",
      writeLease: { ownerId: "owner-2", fencingToken: 2 },
    });
    expect(
      (await application.listEvents("document-1"))
        .filter((event) => event.eventType.startsWith("write_lease."))
        .map((event) => event.eventType),
    ).toEqual(["write_lease.acquired", "write_lease.released", "write_lease.acquired"]);
  });

  it("replaces an expired owner with a monotonically higher fencing token", async () => {
    let now = new Date("2026-07-30T08:00:00.000Z");
    const application = createApplication({ clock: () => new Date(now) });
    await createConversation(application, "conversation-1");
    await createConversation(application, "conversation-2");
    const acquired = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-owner-1",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { ownerId: "owner-1" },
    });
    now = new Date(now.getTime() + 31_000);

    const replacement = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-owner-2",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-2",
      payload: { ownerId: "owner-2" },
    });

    expect(acquired.writeLease?.fencingToken).toBe(1);
    expect(replacement).toMatchObject({
      status: "accepted",
      writeLease: { ownerId: "owner-2", fencingToken: 2 },
    });
    expect(
      (await application.listEvents("document-1"))
        .filter((event) => event.eventType.startsWith("write_lease."))
        .map((event) => ({ eventType: event.eventType, payload: event.payload })),
    ).toMatchObject([
      { eventType: "write_lease.acquired" },
      { eventType: "write_lease.lost", payload: { ownerId: "owner-1", reason: "expired" } },
      { eventType: "write_lease.acquired", payload: { ownerId: "owner-2", fencingToken: 2 } },
    ]);
  });

  it("stops the previous owner and rejects its late write receipt after takeover", async () => {
    const interruptTurn = vi.fn();
    const application = createApplication({ turnInterrupter: { interruptTurn } });
    await createConversation(application, "conversation-1");
    await createConversation(application, "conversation-2");
    const acquired = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-owner-1",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { ownerId: "owner-1" },
    });
    const turn = await application.execute({
      protocolVersion: 1,
      commandId: "start-owner-1-turn",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { content: "移动标题" },
    });
    if (!turn.turnId || !acquired.writeLease) throw new Error("Expected an active leased turn.");
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-owner-1-move",
              name: "nodes.move",
              arguments: {
                targetIds: ["title-1"],
                delta: { x: 10, y: 0 },
                expectedRevision: 4,
                fencingToken: acquired.writeLease.fencingToken,
              },
            },
          ],
        },
      ]),
      { editorToolCallId: () => "internal-owner-1-move" },
    );
    await expect(worker.processTurn(turn.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    const requested = (await application.listEvents("document-1")).find(
      (event) => event.eventType === "tool_call.requested",
    );
    if (
      !requested ||
      !("argumentsHash" in requested.payload) ||
      typeof requested.payload.argumentsHash !== "string"
    ) {
      throw new Error("Expected a persisted write request.");
    }

    const takeover = await application.execute({
      protocolVersion: 1,
      commandId: "takeover-owner-2",
      commandType: "write_lease.takeover",
      documentRef: "document-1",
      conversationId: "conversation-2",
      payload: { ownerId: "owner-2" },
    });

    expect(acquired.writeLease?.fencingToken).toBe(1);
    expect(takeover).toMatchObject({
      status: "accepted",
      writeLease: { ownerId: "owner-2", fencingToken: 2 },
    });
    expect(
      await database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turn.turnId as string)
        .executeTakeFirstOrThrow(),
    ).toEqual({ status: "stopped" });
    expect(interruptTurn).toHaveBeenCalledWith(turn.turnId);
    const lateResult: AgentEditorToolResult = {
      toolCallId: "internal-owner-1-move",
      name: "nodes.move",
      status: "changed",
      summary: "已移动标题。",
      data: {
        documentRevision: 5,
        previousDocumentRevision: 4,
        targetIds: ["title-1"],
      },
    };
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "late-owner-1-receipt",
        commandType: "tool.receipt",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {
          turnId: turn.turnId,
          receipt: {
            documentRef: "document-1",
            toolCallId: lateResult.toolCallId,
            batchId: "batch-owner-1-late",
            fencingToken: acquired.writeLease.fencingToken,
            argumentsHash: requested.payload.argumentsHash,
            expectedRevision: 4,
            beforeRevision: 4,
            afterRevision: 5,
            result: lateResult,
            commit: { commitId: "commit-owner-1-late", revision: 5 },
          },
        },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Execution Receipt does not match the pending write request and lease.",
    });
    await expect(
      database.selectFrom("agent_execution_receipts").selectAll().execute(),
    ).resolves.toEqual([]);
    await expect(worker.processTurn(turn.turnId)).resolves.toEqual({ status: "stopped" });
    expect(
      (await application.listEvents("document-1"))
        .filter(
          (event) =>
            event.causationId === "takeover-owner-2" ||
            (event.eventType === "write_lease.acquired" && event.payload.ownerId === "owner-1"),
        )
        .map((event) => event.eventType),
    ).toEqual([
      "write_lease.acquired",
      "turn.stop_requested",
      "turn.stopped",
      "write_lease.lost",
      "write_lease.acquired",
    ]);
  });

  it("interrupts an active turn on an external revision and resumes only by explicit command", async () => {
    const interruptTurn = vi.fn();
    const application = createApplication({ turnInterrupter: { interruptTurn } });
    await createConversation(application, "conversation-revision");
    await application.execute({
      protocolVersion: 1,
      commandId: "acquire-revision-owner",
      commandType: "write_lease.acquire",
      documentRef: "document-1",
      conversationId: "conversation-revision",
      payload: { ownerId: "revision-owner" },
    });
    const turn = await application.execute({
      protocolVersion: 1,
      commandId: "start-revision-turn",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-revision",
      payload: { content: "移动标题" },
    });
    if (!turn.turnId) throw new Error("Expected an Agent turn.");

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "interrupt-revision-turn",
        commandType: "turn.interrupt",
        documentRef: "document-1",
        conversationId: "conversation-revision",
        payload: {
          turnId: turn.turnId,
          previousDocumentRevision: 7,
          documentRevision: 8,
          reason: "document_revision_changed",
        },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: turn.turnId });
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["status", "pending_plan_tool_calls"])
        .where("turn_id", "=", turn.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "interrupted", pending_plan_tool_calls: [] });
    await expect(
      database
        .selectFrom("agent_write_leases")
        .select(["owner_id", "owner_conversation_id", "expires_at"])
        .where("document_ref", "=", "document-1")
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ owner_id: null, owner_conversation_id: null, expires_at: null });
    expect(interruptTurn).toHaveBeenCalledWith(turn.turnId);
    expect(
      (await application.listEvents("document-1"))
        .filter((event) => event.causationId === "interrupt-revision-turn")
        .map((event) => ({ eventType: event.eventType, payload: event.payload })),
    ).toEqual([
      {
        eventType: "turn.interrupted",
        payload: {
          status: "interrupted",
          reason: "document_revision_changed",
          previousDocumentRevision: 7,
          documentRevision: 8,
        },
      },
      {
        eventType: "write_lease.lost",
        payload: expect.objectContaining({
          ownerId: "revision-owner",
          fencingToken: 1,
          reason: "document_revision_changed",
        }),
      },
    ]);

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "steer-interrupted-revision-turn",
        commandType: "turn.steer",
        documentRef: "document-1",
        conversationId: "conversation-revision",
        payload: { turnId: turn.turnId, content: "直接继续" },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Interrupted Agent turns require an explicit revision resume.",
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "resume-stale-revision-turn",
        commandType: "turn.resume",
        documentRef: "document-1",
        conversationId: "conversation-revision",
        payload: { turnId: turn.turnId, documentRevision: 7 },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Agent turn must resume from its interrupted document revision.",
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turn.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "interrupted" });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "resume-revision-turn",
        commandType: "turn.resume",
        documentRef: "document-1",
        conversationId: "conversation-revision",
        payload: { turnId: turn.turnId, documentRevision: 8 },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: turn.turnId });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turn.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "queued" });
    expect(
      (await application.listEvents("document-1")).find(
        (event) => event.causationId === "resume-revision-turn",
      ),
    ).toMatchObject({
      eventType: "turn.continued",
      payload: { status: "queued", reason: "revision_resume", documentRevision: 8 },
    });
  });

  it("returns the existing result for concurrent retries of one commandId", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "command-create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: {},
    });
    const command = {
      protocolVersion: 1,
      commandId: "command-turn-1",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: { content: "把标题改成设备总览" },
    } as const;

    const results = await Promise.all(
      Array.from({ length: 8 }, () => application.execute(command)),
    );

    expect(results.filter((result) => result.status === "accepted")).toHaveLength(1);
    expect(results.filter((result) => result.status === "duplicate")).toHaveLength(7);
    expect(new Set(results.map((result) => result.turnId)).size).toBe(1);
    expect(new Set(results.map((result) => result.messageId)).size).toBe(1);
    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(1);
    expect((await application.listEvents("document-1")).map((event) => event.eventType)).toEqual([
      "conversation.created",
      "conversation.selected",
      "conversation.selected",
      "conversation.title_updated",
      "user_message.created",
      "turn.queued",
    ]);
  });

  it("steers, stops, and starts a new turn with durable turn boundaries", async () => {
    const interruptTurn = vi.fn();
    const turnIds = ["turn-active", "turn-new"];
    const messageIds = ["message-initial", "message-steering", "message-new"];
    const application = createApplication({
      conversationSettings: { thinkingMode: "disabled", reasoningEffort: "max" },
      ids: {
        eventId: createUuid,
        turnId: () => turnIds.shift() ?? "unexpected-turn",
        messageId: () => messageIds.shift() ?? "unexpected-message",
      },
      turnInterrupter: { interruptTurn },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {},
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "start-1",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { content: "移动并改色" },
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "steer-1",
        commandType: "turn.steer",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { turnId: "turn-active", content: "只移动，不要改色" },
      }),
    ).resolves.toMatchObject({
      status: "accepted",
      turnId: "turn-active",
      messageId: "message-steering",
    });
    expect(
      await database
        .selectFrom("agent_turns")
        .select(["status", "generation"])
        .where("turn_id", "=", "turn-active")
        .executeTakeFirstOrThrow(),
    ).toEqual({ status: "queued", generation: 1 });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "stop-and-start-1",
        commandType: "turn.stop_and_start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { turnId: "turn-active", content: "创建一个独立的新布局" },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: "turn-new", messageId: "message-new" });
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "stop-and-start-1",
        commandType: "turn.stop_and_start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { turnId: "turn-active", content: "创建一个独立的新布局" },
      }),
    ).resolves.toMatchObject({ status: "duplicate", turnId: "turn-new" });

    expect(
      await database
        .selectFrom("agent_turns")
        .select(["turn_id", "status", "thinking_mode", "reasoning_effort"])
        .orderBy("created_at")
        .execute(),
    ).toEqual([
      {
        turn_id: "turn-active",
        status: "stopped",
        thinking_mode: "disabled",
        reasoning_effort: "max",
      },
      {
        turn_id: "turn-new",
        status: "queued",
        thinking_mode: "disabled",
        reasoning_effort: "max",
      },
    ]);
    expect((await application.listEvents("document-1")).map((event) => event.eventType)).toEqual([
      "conversation.created",
      "conversation.selected",
      "conversation.selected",
      "conversation.title_updated",
      "user_message.created",
      "turn.queued",
      "steering_message.created",
      "turn.queued",
      "turn.stop_requested",
      "turn.stopped",
      "user_message.created",
      "turn.queued",
    ]);
    expect(interruptTurn).toHaveBeenCalledTimes(2);
    expect(interruptTurn).toHaveBeenNthCalledWith(1, "turn-active");
    expect(interruptTurn).toHaveBeenNthCalledWith(2, "turn-active");
  });

  it("projects the conversation lifecycle and requires active turns to stop before deletion", async () => {
    let now = new Date("2026-07-30T08:00:00.000Z");
    const application = createApplication({ clock: () => now });
    const command = (
      commandId: string,
      commandType:
        | "conversation.create"
        | "conversation.select"
        | "conversation.rename"
        | "conversation.archive"
        | "conversation.restore"
        | "conversation.delete",
      payload: { title: string } | Record<string, never> = {},
    ) =>
      application.execute({
        protocolVersion: 1,
        commandId,
        commandType,
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload,
      } as Parameters<typeof application.execute>[0]);

    await expect(command("create-1", "conversation.create")).resolves.toMatchObject({
      status: "accepted",
    });
    now = new Date("2026-07-30T08:01:00.000Z");
    await application.execute({
      protocolVersion: 1,
      commandId: "turn-1",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { content: "  把冷站设备重新排成两列并对齐  " },
    });
    expect(
      await database
        .selectFrom("agent_conversations")
        .select(["title", "title_source", "state", "last_used_at"])
        .executeTakeFirstOrThrow(),
    ).toEqual({
      title: "把冷站设备重新排成两列并对齐",
      title_source: "generated",
      state: "active",
      last_used_at: now,
    });

    now = new Date("2026-07-30T08:02:00.000Z");
    await command("rename-1", "conversation.rename", { title: " 冷站布局 " });
    await command("archive-1", "conversation.archive");
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "turn-archived",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { content: "不应接受" },
      }),
    ).resolves.toMatchObject({ status: "rejected", reason: "Agent conversation is archived." });
    await command("restore-1", "conversation.restore");
    await command("select-1", "conversation.select");
    await expect(command("delete-1", "conversation.delete")).resolves.toMatchObject({
      status: "rejected",
      reason: "Agent conversation has an active turn.",
    });
    await database
      .updateTable("agent_turns")
      .set({ status: "running" })
      .where("conversation_id", "=", "conversation-1")
      .executeTakeFirstOrThrow();
    await expect(command("delete-2", "conversation.delete")).resolves.toMatchObject({
      status: "rejected",
      reason: "Agent conversation has an active turn.",
    });

    expect(
      await database
        .selectFrom("agent_conversations")
        .select(["title", "title_source", "state", "deleted_at"])
        .executeTakeFirstOrThrow(),
    ).toEqual({
      title: "冷站布局",
      title_source: "manual",
      state: "active",
      deleted_at: null,
    });
    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(1);
    expect((await application.listEvents("document-1")).map((event) => event.eventType)).toEqual([
      "conversation.created",
      "conversation.selected",
      "conversation.selected",
      "conversation.title_updated",
      "user_message.created",
      "turn.queued",
      "conversation.title_updated",
      "conversation.archived",
      "conversation.restored",
      "conversation.selected",
    ]);
    expect(await database.selectFrom("agent_commands").selectAll().execute()).toHaveLength(9);
  });

  it("deletes an inactive conversation trace and retains its command tombstone", async () => {
    const now = new Date("2026-07-30T08:00:00.000Z");
    const application = createApplication({ clock: () => now });
    const execute = (
      commandId: string,
      commandType: "conversation.create" | "conversation.rename" | "conversation.delete",
      payload: { title: string } | Record<string, never> = {},
    ) =>
      application.execute({
        protocolVersion: 1,
        commandId,
        commandType,
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload,
      } as Parameters<typeof application.execute>[0]);

    await execute("create-1", "conversation.create");
    await execute("rename-1", "conversation.rename", { title: "冷站布局" });
    await expect(execute("delete-1", "conversation.delete")).resolves.toMatchObject({
      status: "accepted",
    });

    expect(
      await database
        .selectFrom("agent_conversations")
        .select(["title", "title_source", "state", "deleted_at"])
        .executeTakeFirstOrThrow(),
    ).toEqual({ title: null, title_source: "manual", state: "deleted", deleted_at: now });
    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(0);
    expect((await application.listEvents("document-1")).map((event) => event.eventType)).toEqual([
      "conversation.deleted",
    ]);
    expect(await database.selectFrom("agent_commands").selectAll().execute()).toHaveLength(3);
    await expect(execute("delete-1", "conversation.delete")).resolves.toMatchObject({
      status: "duplicate",
    });
    await expect(execute("create-2", "conversation.create")).resolves.toMatchObject({
      status: "rejected",
      reason: "Agent conversation tombstone already exists.",
    });
  });

  it("includes management payloads in commandId deduplication", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {},
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "rename-1",
      commandType: "conversation.rename",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { title: "标题 A" },
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "rename-1",
        commandType: "conversation.rename",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { title: "标题 B" },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "commandId was already used for a different command.",
    });
  });

  it("rolls back the command and turn projection when an event unique constraint fails", async () => {
    const eventIds = [
      "conversation-created",
      "conversation-selected",
      "turn-event-fixed",
      "turn-event-fixed",
    ];
    const application = createApplication({
      ids: {
        eventId: () => eventIds.shift() ?? "unexpected-event",
        messageId: () => "message-fixed",
        turnId: () => "turn-fixed",
      },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "command-create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: {},
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "command-turn-1",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: { content: "这条命令必须整体回滚" },
      }),
    ).rejects.toThrow();

    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(0);
    expect(await database.selectFrom("agent_commands").selectAll().execute()).toHaveLength(1);
    expect(await database.selectFrom("agent_events").selectAll().execute()).toHaveLength(2);
    await expect(boss.findJobs(TURN_WAKEUP_QUEUE, { queued: true })).resolves.toEqual([]);
  });

  it("rolls back facts and the pg-boss job when the command transaction fails after enqueue", async () => {
    const application = createPostgresAgentApplication(database, {
      defaultPrincipal: PRINCIPAL_A,
      turnWakeupPublisher: {
        async enqueue(transaction, turnId) {
          await turnWakeupPublisher.enqueue(transaction, turnId);
          throw new Error("Fail after persisting the pg-boss job.");
        },
      },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-before-enqueue-failure",
      commandType: "conversation.create",
      documentRef: "document-enqueue-failure",
      conversationId: "conversation-enqueue-failure",
      payload: {},
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "turn-enqueue-failure",
        commandType: "turn.start",
        documentRef: "document-enqueue-failure",
        conversationId: "conversation-enqueue-failure",
        payload: { content: "整个命令必须回滚" },
      }),
    ).rejects.toThrow("Fail after persisting the pg-boss job.");

    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(0);
    expect(await database.selectFrom("agent_commands").selectAll().execute()).toHaveLength(1);
    expect(await database.selectFrom("agent_events").selectAll().execute()).toHaveLength(2);
    await expect(boss.findJobs(TURN_WAKEUP_QUEUE, { queued: true })).resolves.toEqual([]);
  });

  it("aborts the old model attempt and resumes a steering message on the same turn", async () => {
    let firstAttemptStarted!: (signal: AbortSignal) => void;
    const firstAttempt = new Promise<AbortSignal>((resolve) => {
      firstAttemptStarted = resolve;
    });
    const userMessages: string[] = [];
    const model = createFakeAgentModel(async (input) => {
      userMessages.push(input.userMessage);
      if (userMessages.length === 1) {
        firstAttemptStarted(input.signal);
        await new Promise<never>((_resolve, reject) => {
          input.signal.addEventListener("abort", () => reject(input.signal.reason), { once: true });
        });
      }
      return { status: "completed", reply: `Reply: ${input.userMessage}` };
    });
    const worker = createTurnWorker(database, model, {
      attemptId: (() => {
        const attemptIds = ["attempt-old", "attempt-steered"];
        return () => attemptIds.shift() ?? "unexpected-attempt";
      })(),
    });
    const application = createApplication({ turnInterrupter: worker });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-steering",
      commandType: "conversation.create",
      documentRef: "document-steering",
      conversationId: "conversation-steering",
      payload: {},
    });
    const started = await application.execute({
      protocolVersion: 1,
      commandId: "start-steering",
      commandType: "turn.start",
      documentRef: "document-steering",
      conversationId: "conversation-steering",
      payload: { content: "移动并改色" },
    });
    const turnId = started.turnId as string;
    const processingOldAttempt = worker.processTurn(turnId);
    const oldSignal = await firstAttempt;

    await application.execute({
      protocolVersion: 1,
      commandId: "steer-running",
      commandType: "turn.steer",
      documentRef: "document-steering",
      conversationId: "conversation-steering",
      payload: { turnId, content: "只移动，不要改色" },
    });

    expect(oldSignal.aborted).toBe(true);
    const processingSteeredAttempt = worker.processTurn(turnId);
    await expect(processingOldAttempt).resolves.toEqual({ status: "superseded" });
    await expect(processingSteeredAttempt).resolves.toEqual({ status: "completed" });
    expect(userMessages).toEqual(["移动并改色", "只移动，不要改色"]);
    expect(
      (await application.listEvents("document-steering"))
        .filter((event) => event.eventType === "content_block.completed")
        .map((event) => event.payload),
    ).toEqual([
      {
        blockId: `${turnId}:assistant`,
        attemptId: "attempt-steered",
        kind: "assistant",
        text: "Reply: 只移动，不要改色",
      },
    ]);
  });

  it("persists reasoning and reply before completing a turn exactly once", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-worker-conversation",
      commandType: "conversation.create",
      documentRef: "document-worker",
      conversationId: "conversation-worker",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-worker-turn",
      commandType: "turn.start",
      documentRef: "document-worker",
      conversationId: "conversation-worker",
      payload: { content: "说明当前画布状态" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const turnId = acceptance.turnId;

    const model = createScriptedAgentModel([
      {
        status: "completed",
        reasoning: "先读取已持久化的用户意图。",
        reply: "当前画布为空。",
      },
    ]);
    const worker = createTurnWorker(database, model, { attemptId: () => "attempt-worker" });

    const workId = await startPgBossTurnWorker(boss, worker);
    try {
      await vi.waitFor(
        async () => {
          await expect(
            database
              .selectFrom("agent_turns")
              .select("status")
              .where("turn_id", "=", turnId)
              .executeTakeFirstOrThrow(),
          ).resolves.toEqual({ status: "completed" });
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: workId, wait: true });
    }
    await expect(
      database
        .selectFrom("agent_turns")
        .select("pending_plan_tool_calls")
        .where("turn_id", "=", turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ pending_plan_tool_calls: [] });
    const completedEvents = await application.listEvents("document-worker");
    expect(completedEvents.map((event) => event.eventType)).toEqual([
      "conversation.created",
      "conversation.selected",
      "conversation.selected",
      "conversation.title_updated",
      "user_message.created",
      "turn.queued",
      "turn.started",
      "content_block.completed",
      "content_block.completed",
      "turn.completed",
    ]);
    expect(
      completedEvents
        .filter((event) => event.eventType === "content_block.completed")
        .map((event) => event.payload),
    ).toEqual([
      {
        blockId: `${turnId}:reasoning`,
        attemptId: "attempt-worker",
        kind: "reasoning",
        text: "先读取已持久化的用户意图。",
      },
      {
        blockId: `${turnId}:assistant`,
        attemptId: "attempt-worker",
        kind: "assistant",
        text: "当前画布为空。",
      },
    ]);
    const duplicateJobId = await boss.send(TURN_WAKEUP_QUEUE, { turnId });
    if (!duplicateJobId) throw new Error("Expected the duplicate wake-up job to be persisted.");
    const duplicateWorkId = await startPgBossTurnWorker(boss, worker);
    try {
      await vi.waitFor(
        async () => {
          await expect(
            boss.findJobs(TURN_WAKEUP_QUEUE, { id: duplicateJobId }),
          ).resolves.toMatchObject([{ state: "completed" }]);
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: duplicateWorkId, wait: true });
    }
    await expect(application.listEvents("document-worker")).resolves.toEqual(completedEvents);
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "completed" });
  });

  it("runs three Agent turns while excess turns wait durably and stopped waiters stay stopped", async () => {
    const application = createApplication();
    const modelTurnIds: string[] = [];
    const activeModelTurns = new Set<string>();
    const modelReleases = new Map<string, () => void>();
    let maximumConcurrentModels = 0;
    let releaseFutureModels = false;
    const releaseAllModels = () => {
      releaseFutureModels = true;
      for (const release of modelReleases.values()) release();
    };
    const model = createFakeAgentModel(
      (input) =>
        new Promise<AgentModelResult>((resolve) => {
          modelTurnIds.push(input.turnId);
          activeModelTurns.add(input.turnId);
          maximumConcurrentModels = Math.max(maximumConcurrentModels, activeModelTurns.size);
          const release = () => {
            if (!activeModelTurns.delete(input.turnId)) return;
            modelReleases.delete(input.turnId);
            resolve({ status: "completed", reply: `已完成 ${input.turnId}` });
          };
          modelReleases.set(input.turnId, release);
          if (releaseFutureModels) release();
        }),
    );
    const worker = createTurnWorker(database, model);
    const turns: Array<{ turnId: string; documentRef: string; conversationId: string }> = [];

    for (let index = 1; index <= 5; index += 1) {
      const documentRef = `document-concurrency-${index}`;
      const conversationId = `conversation-concurrency-${index}`;
      await application.execute({
        protocolVersion: 1,
        commandId: `create-concurrency-${index}`,
        commandType: "conversation.create",
        documentRef,
        conversationId,
        payload: {},
      });
      const acceptance = await application.execute({
        protocolVersion: 1,
        commandId: `start-concurrency-${index}`,
        commandType: "turn.start",
        documentRef,
        conversationId,
        payload: { content: `执行并发回合 ${index}` },
      });
      if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
      turns.push({ turnId: acceptance.turnId, documentRef, conversationId });
    }

    const workId = await startPgBossTurnWorker(boss, worker);
    try {
      await vi.waitFor(() => expect(modelTurnIds).toHaveLength(3), {
        timeout: 10_000,
        interval: 100,
      });
      const turnRows = await database
        .selectFrom("agent_turns")
        .select(["turn_id", "status", "budget_model_used"])
        .where(
          "turn_id",
          "in",
          turns.map((turn) => turn.turnId),
        )
        .execute();
      expect(turnRows.filter((turn) => turn.status === "running")).toHaveLength(3);
      const waitingTurns = turnRows.filter((turn) => turn.status === "queued");
      expect(waitingTurns).toHaveLength(2);
      expect(waitingTurns.map((turn) => turn.budget_model_used)).toEqual([0, 0]);
      await expect(boss.findJobs(TURN_WAKEUP_QUEUE, { queued: true })).resolves.toHaveLength(2);
      await expect(
        database.selectFrom("agent_write_leases").selectAll().execute(),
      ).resolves.toEqual([]);

      const stoppedWaiter = turns.find((turn) => turn.turnId === waitingTurns[0]?.turn_id);
      if (!stoppedWaiter) throw new Error("Expected a persistently queued Agent turn.");
      await application.execute({
        protocolVersion: 1,
        commandId: "stop-capacity-waiter",
        commandType: "turn.stop",
        documentRef: stoppedWaiter.documentRef,
        conversationId: stoppedWaiter.conversationId,
        payload: { turnId: stoppedWaiter.turnId },
      });

      for (const turnId of [...modelTurnIds]) modelReleases.get(turnId)?.();
      await vi.waitFor(() => expect(modelTurnIds).toHaveLength(4), {
        timeout: 10_000,
        interval: 100,
      });
      expect(modelTurnIds).not.toContain(stoppedWaiter.turnId);
      modelReleases.get(modelTurnIds[3] as string)?.();

      await vi.waitFor(
        async () => {
          const finalTurns = await database
            .selectFrom("agent_turns")
            .select(["turn_id", "status", "budget_model_used"])
            .where(
              "turn_id",
              "in",
              turns.map((turn) => turn.turnId),
            )
            .execute();
          expect(finalTurns.filter((turn) => turn.status === "completed")).toHaveLength(4);
          expect(finalTurns).toContainEqual({
            turn_id: stoppedWaiter.turnId,
            status: "stopped",
            budget_model_used: 0,
          });
        },
        { timeout: 10_000, interval: 100 },
      );
      expect(maximumConcurrentModels).toBe(3);
    } finally {
      releaseAllModels();
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: workId, wait: true });
    }
  });

  it("requeues queued and running turns from PostgreSQL after an API or worker restart", async () => {
    const application = createApplication();
    const turnIds: string[] = [];
    for (const suffix of ["queued", "running"]) {
      const documentRef = `document-recovery-${suffix}`;
      const conversationId = `conversation-recovery-${suffix}`;
      await application.execute({
        protocolVersion: 1,
        commandId: `create-recovery-${suffix}`,
        commandType: "conversation.create",
        documentRef,
        conversationId,
        payload: {},
      });
      const acceptance = await application.execute({
        protocolVersion: 1,
        commandId: `start-recovery-${suffix}`,
        commandType: "turn.start",
        documentRef,
        conversationId,
        payload: { content: `恢复 ${suffix} 回合` },
      });
      if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
      turnIds.push(acceptance.turnId);
    }
    const runningTurnId = turnIds[1];
    if (!runningTurnId) throw new Error("Expected a running recovery turn.");
    const restartAt = new Date("2026-08-03T00:00:00.000Z");
    await database
      .updateTable("agent_turns")
      .set({ status: "running", runtime_started_at: restartAt })
      .where("turn_id", "=", runningTurnId)
      .executeTakeFirstOrThrow();
    await boss.deleteAllJobs(TURN_WAKEUP_QUEUE);

    await expect(recoverActiveTurnWakeups(database, turnWakeupPublisher)).resolves.toBe(2);

    const completedTurnIds: string[] = [];
    const worker = createTurnWorker(
      database,
      createFakeAgentModel((input) => {
        completedTurnIds.push(input.turnId);
        return { status: "completed", reply: `已恢复 ${input.turnId}` };
      }),
      { clock: () => restartAt },
    );
    const workId = await startPgBossTurnWorker(boss, worker);
    try {
      await vi.waitFor(
        async () => {
          await expect(
            database
              .selectFrom("agent_turns")
              .select(["turn_id", "status"])
              .where("turn_id", "in", turnIds)
              .orderBy("turn_id")
              .execute(),
          ).resolves.toEqual(
            [...turnIds].sort().map((turnId) => ({ turn_id: turnId, status: "completed" })),
          );
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: workId, wait: true });
    }
    expect(completedTurnIds.sort()).toEqual([...turnIds].sort());
  }, 15_000);

  it("rebuilds a bounded model context after a worker restart and records its sources", async () => {
    const application = createApplication();
    const documentRef = "document-context";
    const conversationId = "conversation-context";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-context-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const oldTurn = await application.execute({
      protocolVersion: 1,
      commandId: "start-old-context-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "Find the title node" },
    });
    if (!oldTurn.turnId) throw new Error("Expected the old context turn to be accepted.");
    await expect(
      createTurnWorker(
        database,
        createScriptedAgentModel([
          {
            status: "completed",
            reasoning: "Old reasoning must not be replayed.",
            reply: "The title node is node-title.",
          },
        ]),
      ).processTurn(oldTurn.turnId),
    ).resolves.toEqual({ status: "completed" });

    const currentTurn = await application.execute({
      protocolVersion: 1,
      commandId: "start-current-context-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "Move that title node" },
    });
    if (!currentTurn.turnId) throw new Error("Expected the current context turn to be accepted.");
    const requestingWorker = createTurnWorker(
      database,
      createFakeAgentModel(async (_input, stream) => {
        await stream.emit({ kind: "reasoning", text: "I need the latest workspace summary." });
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-workspace-context",
              name: "workspace.get_summary",
              arguments: {},
            },
          ],
        };
      }),
      { editorToolCallId: () => "internal-workspace-context" },
    );
    await expect(requestingWorker.processTurn(currentTurn.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "complete-workspace-context",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: currentTurn.turnId,
        result: {
          toolCallId: "internal-workspace-context",
          name: "workspace.get_summary",
          status: "noop",
          summary: "The workspace contains 24 nodes.",
          data: {
            documentRevision: 9,
            snapshotRevision: 14,
            nodeCount: 24,
            selectedCount: 2,
            materialCount: 6,
          },
        },
      },
    });

    let capturedContext: ModelContextProjection | undefined;
    const restartedWorker = createTurnWorker(
      database,
      createFakeAgentModel((input) => {
        capturedContext = input.context;
        return { status: "completed", reply: "The current workspace revision is 9." };
      }),
    );
    await expect(restartedWorker.processTurn(currentTurn.turnId)).resolves.toEqual({
      status: "completed",
    });

    expect(capturedContext).toMatchObject({
      systemConstraints: expect.stringContaining("stable target IDs"),
      toolCatalog: expect.arrayContaining(["workspace.get_summary", "nodes.move"]),
      currentIntent: "Move that title node",
      workspaceSummary: {
        sourceToolCallId: "internal-workspace-context",
        documentRevision: 9,
        nodeCount: 24,
      },
      activeToolLoop: [
        {
          reasoning: "I need the latest workspace summary.",
          assistantToolCalls: [
            { toolCallId: "provider-workspace-context", name: "workspace.get_summary" },
          ],
          toolResults: [
            { toolCallId: "provider-workspace-context", name: "workspace.get_summary" },
          ],
        },
      ],
      audit: { workspaceRevision: 9, coveredEventCursor: expect.any(String) },
    });
    expect(JSON.stringify(capturedContext)).not.toContain("Old reasoning must not be replayed.");
    await expect(
      database
        .selectFrom("agent_context_summaries")
        .select(["covered_event_cursor", "workspace_revision"])
        .where("document_ref", "=", documentRef)
        .where("conversation_id", "=", conversationId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      covered_event_cursor: capturedContext?.audit.coveredEventCursor,
      workspace_revision: 9,
    });
  });

  it("sequences parallel read-only editor tools before continuing the model", async () => {
    const application = createApplication();
    const documentRef = "document-parallel-reads";
    const conversationId = "conversation-parallel-reads";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-parallel-reads-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-parallel-reads-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "读取节点数量和画布背景色，不要修改画布。" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");

    const generate = vi.fn((input: Parameters<Parameters<typeof createFakeAgentModel>[0]>[0]) => {
      if (generate.mock.calls.length === 1) {
        return {
          status: "continue" as const,
          toolCalls: [
            {
              toolCallId: "provider-summary-read",
              name: "workspace.get_summary" as const,
              arguments: {},
            },
            {
              toolCallId: "provider-settings-read",
              name: "canvas.get_settings" as const,
              arguments: { fields: ["backgroundColor"] },
            },
          ],
        };
      }
      expect(input.toolResults).toEqual([
        {
          toolCallId: "provider-summary-read",
          name: "workspace.get_summary",
          status: "noop",
          summary: "画布包含 24 个节点。",
          data: {
            documentRevision: 9,
            snapshotRevision: 14,
            nodeCount: 24,
            selectedCount: 2,
            materialCount: 6,
          },
        },
        {
          toolCallId: "provider-settings-read",
          name: "canvas.get_settings",
          status: "noop",
          summary: "画布背景色为 #f4f5f6。",
          data: { documentRevision: 9, settings: { backgroundColor: "#f4f5f6" } },
        },
      ]);
      return { status: "completed" as const, reply: "当前有 24 个节点，背景色为 #f4f5f6。" };
    });
    const internalToolCallIds = ["internal-summary-read", "internal-settings-read"];
    const attemptIds = ["attempt-parallel-reads", "attempt-parallel-reads-final"];
    const worker = createTurnWorker(database, createFakeAgentModel(generate), {
      editorToolCallId: () => internalToolCallIds.shift() ?? "unexpected-tool-call",
      attemptId: () => attemptIds.shift() ?? "unexpected-attempt",
    });

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    expect(generate).toHaveBeenCalledTimes(1);
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["pending_read_tool_calls", "pending_read_tool_attempt_id"])
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      pending_read_tool_calls: [
        {
          toolCallId: "provider-settings-read",
          name: "canvas.get_settings",
          arguments: { fields: ["backgroundColor"] },
        },
      ],
      pending_read_tool_attempt_id: "attempt-parallel-reads",
    });

    await application.execute({
      protocolVersion: 1,
      commandId: "complete-summary-read",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: acceptance.turnId,
        result: {
          toolCallId: "internal-summary-read",
          name: "workspace.get_summary",
          status: "noop",
          summary: "画布包含 24 个节点。",
          data: {
            documentRevision: 9,
            snapshotRevision: 14,
            nodeCount: 24,
            selectedCount: 2,
            materialCount: 6,
          },
        },
      },
    });
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    expect(generate).toHaveBeenCalledTimes(1);

    await application.execute({
      protocolVersion: 1,
      commandId: "complete-settings-read",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: acceptance.turnId,
        result: {
          toolCallId: "internal-settings-read",
          name: "canvas.get_settings",
          status: "noop",
          summary: "画布背景色为 #f4f5f6。",
          data: { documentRevision: 9, settings: { backgroundColor: "#f4f5f6" } },
        },
      },
    });
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });
    expect(generate).toHaveBeenCalledTimes(2);
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select(["provider_tool_call_id", "attempt_id", "status"])
        .where("turn_id", "=", acceptance.turnId)
        .orderBy("created_at", "asc")
        .execute(),
    ).resolves.toEqual([
      {
        provider_tool_call_id: "provider-summary-read",
        attempt_id: "attempt-parallel-reads",
        status: "completed",
      },
      {
        provider_tool_call_id: "provider-settings-read",
        attempt_id: "attempt-parallel-reads",
        status: "completed",
      },
    ]);
  });

  it("executes only the first state-changing tool from a model continuation", async () => {
    const application = createApplication();
    const documentRef = "document-sequential-writes";
    const conversationId = "conversation-sequential-writes";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-sequential-writes-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-sequential-writes-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "依次选择两个节点" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");

    const model = createScriptedAgentModel([
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "provider-write-one",
            name: "selection.set",
            arguments: { targetIds: ["node-1"], expectedRevision: 9 },
          },
          {
            toolCallId: "provider-write-two-discarded",
            name: "selection.set",
            arguments: { targetIds: ["node-2"], expectedRevision: 9 },
          },
        ],
      },
      (input) => {
        expect(input.toolResults).toEqual([
          {
            toolCallId: "provider-write-one",
            name: "selection.set",
            status: "changed",
            summary: "已选择第一个节点。",
            data: { documentRevision: 9, targetIds: ["node-1"] },
          },
        ]);
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-write-two-reissued",
              name: "selection.set",
              arguments: { targetIds: ["node-2"], expectedRevision: 9 },
            },
          ],
        };
      },
      (input) => {
        expect(input.toolResults).toEqual([
          expect.objectContaining({
            toolCallId: "provider-write-one",
            name: "selection.set",
            status: "changed",
          }),
          expect.objectContaining({
            toolCallId: "provider-write-two-reissued",
            name: "selection.set",
            status: "changed",
          }),
        ]);
        return { status: "completed", reply: "已依次选择两个节点。" };
      },
    ]);
    const internalToolCallIds = ["internal-write-one", "internal-write-two"];
    const worker = createTurnWorker(database, model, {
      editorToolCallId: () => internalToolCallIds.shift() ?? "unexpected-tool-call",
    });

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select(["tool_call_id", "provider_tool_call_id", "name", "status"])
        .where("turn_id", "=", acceptance.turnId)
        .execute(),
    ).resolves.toEqual([
      {
        tool_call_id: "internal-write-one",
        provider_tool_call_id: "provider-write-one",
        name: "selection.set",
        status: "requested",
      },
    ]);

    await application.execute({
      protocolVersion: 1,
      commandId: "complete-write-one",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: acceptance.turnId,
        result: {
          toolCallId: "internal-write-one",
          name: "selection.set",
          status: "changed",
          summary: "已选择第一个节点。",
          data: { documentRevision: 9, targetIds: ["node-1"] },
        },
      },
    });
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });

    await application.execute({
      protocolVersion: 1,
      commandId: "complete-write-two",
      commandType: "tool.result",
      documentRef,
      conversationId,
      payload: {
        turnId: acceptance.turnId,
        result: {
          toolCallId: "internal-write-two",
          name: "selection.set",
          status: "changed",
          summary: "已选择第二个节点。",
          data: { documentRevision: 9, targetIds: ["node-2"] },
        },
      },
    });
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select("provider_tool_call_id")
        .where("turn_id", "=", acceptance.turnId)
        .orderBy("created_at", "asc")
        .execute(),
    ).resolves.toEqual([
      { provider_tool_call_id: "provider-write-one" },
      { provider_tool_call_id: "provider-write-two-reissued" },
    ]);
  });

  it("preserves provider order when a continuation mixes reads and writes", async () => {
    const application = createApplication();
    const documentRef = "document-mixed-tools";
    const conversationId = "conversation-mixed-tools";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-mixed-tools-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-mixed-tools-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "读取工作区后选择节点" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");

    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-mixed-read",
              name: "workspace.get_summary",
              arguments: {},
            },
            {
              toolCallId: "provider-mixed-write-discarded",
              name: "selection.set",
              arguments: { targetIds: ["node-1"], expectedRevision: 9 },
            },
          ],
        },
      ]),
      { editorToolCallId: () => "internal-mixed-read" },
    );

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select(["tool_call_id", "provider_tool_call_id", "name"])
        .where("turn_id", "=", acceptance.turnId)
        .execute(),
    ).resolves.toEqual([
      {
        tool_call_id: "internal-mixed-read",
        provider_tool_call_id: "provider-mixed-read",
        name: "workspace.get_summary",
      },
    ]);
  });

  it("exposes active content snapshots and compacts them into completed blocks", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-streaming-conversation",
      commandType: "conversation.create",
      documentRef: "document-streaming",
      conversationId: "conversation-streaming",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-streaming-turn",
      commandType: "turn.start",
      documentRef: "document-streaming",
      conversationId: "conversation-streaming",
      payload: { content: "流式回答" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    let continueGeneration!: () => void;
    const generationPaused = new Promise<void>((resolve) => {
      continueGeneration = resolve;
    });
    let contentStarted!: () => void;
    const contentWasStarted = new Promise<void>((resolve) => {
      contentStarted = resolve;
    });
    const model = createFakeAgentModel(async (_input, stream) => {
      await stream.emit({ kind: "reasoning", text: "先检查" });
      contentStarted();
      await generationPaused;
      await stream.emit({ kind: "assistant", text: "完成回复" });
      return { status: "completed", reasoning: "先检查", reply: "完成回复" };
    });
    const worker = createTurnWorker(database, model, { attemptId: () => "attempt-streaming" });
    const work = worker.processTurn(acceptance.turnId);
    await contentWasStarted;

    await expect(application.listActiveContent("document-streaming")).resolves.toEqual([
      {
        conversationId: "conversation-streaming",
        turnId: acceptance.turnId,
        blockId: `${acceptance.turnId}:reasoning`,
        attemptId: "attempt-streaming",
        kind: "reasoning",
        text: "先检查",
      },
    ]);

    continueGeneration();
    await expect(work).resolves.toEqual({ status: "completed" });
    await expect(application.listActiveContent("document-streaming")).resolves.toEqual([]);
    await expect(
      database
        .selectFrom("agent_content_blocks")
        .select(["attempt_id", "kind", "status", "text"])
        .where("turn_id", "=", acceptance.turnId)
        .orderBy("kind")
        .execute(),
    ).resolves.toEqual([
      {
        attempt_id: "attempt-streaming",
        kind: "assistant",
        status: "completed",
        text: "完成回复",
      },
      {
        attempt_id: "attempt-streaming",
        kind: "reasoning",
        status: "completed",
        text: "先检查",
      },
    ]);
  });

  it("persists every public plan change as an auditable version", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-plan-conversation",
      commandType: "conversation.create",
      documentRef: "document-plan",
      conversationId: "conversation-plan",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-plan-turn",
      commandType: "turn.start",
      documentRef: "document-plan",
      conversationId: "conversation-plan",
      payload: { content: "检查并整理画布" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const model = createScriptedAgentModel([
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "plan-create",
            name: "plan.replace",
            arguments: {
              steps: [
                { stepId: "inspect", title: "检查画布", status: "in_progress" },
                { stepId: "arrange", title: "整理布局", status: "pending" },
              ],
            },
          },
        ],
      },
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "plan-complete-inspection",
            name: "plan.update_step",
            arguments: { stepId: "inspect", status: "completed" },
          },
        ],
      },
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "plan-replace",
            name: "plan.replace",
            arguments: {
              steps: [
                { stepId: "inspect", title: "检查画布", status: "completed" },
                { stepId: "report", title: "汇总结果", status: "in_progress" },
              ],
            },
          },
        ],
      },
      { status: "completed", reply: "画布已经检查并整理。" },
    ]);

    await expect(
      createTurnWorker(database, model, {
        attemptId: (() => {
          let attempt = 0;
          return () => `attempt-plan-${(attempt += 1)}`;
        })(),
      }).processTurn(acceptance.turnId),
    ).resolves.toEqual({ status: "completed" });

    const planEvents = (await application.listEvents("document-plan")).filter(
      (event) => event.eventType === "plan.created" || event.eventType === "plan.updated",
    );
    expect(planEvents.map((event) => event.payload)).toEqual([
      {
        planId: `${acceptance.turnId}:plan`,
        version: 1,
        change: "created",
        steps: [
          { stepId: "inspect", title: "检查画布", status: "in_progress" },
          { stepId: "arrange", title: "整理布局", status: "pending" },
        ],
      },
      {
        planId: `${acceptance.turnId}:plan`,
        version: 2,
        previousVersion: 1,
        change: "step_updated",
        steps: [
          { stepId: "inspect", title: "检查画布", status: "completed" },
          { stepId: "arrange", title: "整理布局", status: "pending" },
        ],
      },
      {
        planId: `${acceptance.turnId}:plan`,
        version: 3,
        previousVersion: 2,
        change: "replanned",
        steps: [
          { stepId: "inspect", title: "检查画布", status: "completed" },
          { stepId: "report", title: "汇总结果", status: "in_progress" },
        ],
      },
    ]);
  });

  it("resumes the same turn after the user resolves an editor target clarification", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-observe-conversation",
      commandType: "conversation.create",
      documentRef: "document-observe",
      conversationId: "conversation-observe",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-observe-turn",
      commandType: "turn.start",
      documentRef: "document-observe",
      conversationId: "conversation-observe",
      payload: { content: "选择循环泵" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const clarificationResult: AgentEditorToolResult = {
      toolCallId: "editor-find",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "找到 2 个符合条件的节点，需要选择目标。",
      data: {
        documentRevision: 7,
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵" },
          {
            candidateId: "candidate-2",
            targetId: "pump-2",
            portId: "outlet-b",
            label: "2. B 回路出水口",
            role: "outlet",
            category: "process-piping",
            occupied: false,
            worldPosition: { x: 80, y: 80 },
          },
        ],
      },
    };
    const model = createScriptedAgentModel([
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "editor-find",
            name: "nodes.find",
            arguments: {
              query: { name: "循环泵", nameMatch: "exact" },
              resolveTarget: true,
              fields: ["id", "name", "type"],
              limit: 20,
            },
          },
        ],
      },
      (input) => {
        expect(input.toolResults).toEqual([
          {
            toolCallId: "editor-find",
            name: "nodes.find",
            status: "noop",
            summary: "用户选择了 2. B 回路出水口。",
            data: {
              documentRevision: 7,
              targetIds: ["pump-2"],
              resolvedPorts: [{ nodeId: "pump-2", portId: "outlet-b" }],
            },
          },
        ]);
        return { status: "completed", reply: "已选择第二个循环泵。" };
      },
    ]);
    const worker = createTurnWorker(database, model, {
      editorToolCallId: () => "editor-find",
      attemptId: (() => {
        let attempt = 0;
        return () => `attempt-observe-${(attempt += 1)}`;
      })(),
    });

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    expect(
      (await application.listEvents("document-observe")).filter(
        (event) => event.eventType === "tool_call.requested",
      ),
    ).toHaveLength(1);

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "submit-clarification",
        commandType: "tool.result",
        documentRef: "document-observe",
        conversationId: "conversation-observe",
        payload: { turnId: acceptance.turnId, result: clarificationResult },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: acceptance.turnId });
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "resolve-stale-clarification",
        commandType: "tool.resolve_clarification",
        documentRef: "document-observe",
        conversationId: "conversation-observe",
        payload: {
          turnId: acceptance.turnId,
          toolCallId: "editor-find",
          candidateId: "candidate-2",
          documentRevision: 8,
        },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Clarification candidates belong to a different document revision.",
    });
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "resolve-clarification",
        commandType: "tool.resolve_clarification",
        documentRef: "document-observe",
        conversationId: "conversation-observe",
        payload: {
          turnId: acceptance.turnId,
          toolCallId: "editor-find",
          candidateId: "candidate-2",
          documentRevision: 7,
        },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: acceptance.turnId });
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });

    const events = await application.listEvents("document-observe");
    expect(
      events
        .filter((event) => event.eventType.startsWith("tool_call."))
        .map((event) => event.eventType),
    ).toEqual(["tool_call.requested", "tool_call.needs_clarification", "tool_call.completed"]);
    expect(events.at(-1)).toMatchObject({
      eventType: "turn.completed",
      turnId: acceptance.turnId,
    });
  });

  it("persists one committed nodes.create effect under a stable internal tool identity", async () => {
    const application = createApplication();
    const documentRef = "document-create";
    const conversationId = "conversation-create";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-write-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const leaseAcceptance = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-write-owner",
      commandType: "write_lease.acquire",
      documentRef,
      conversationId,
      payload: { ownerId: "editor-owner" },
    });
    const fencingToken = leaseAcceptance.writeLease?.fencingToken;
    if (!fencingToken) throw new Error("Expected a write execution lease.");
    const turnAcceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-create-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "在画布中央创建标题" },
    });
    if (!turnAcceptance.turnId) throw new Error("Expected turn.start to return a turnId.");

    const normalizedArguments = {
      materialType: "text.multi",
      worldPosition: { x: 160, y: 90 },
      initial: { text: "设备总览" },
      expectedRevision: 7,
      fencingToken,
    } as const;
    const model = createScriptedAgentModel([
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "provider-create-1",
            name: "nodes.create",
            arguments: normalizedArguments,
          },
        ],
      },
      (input) => {
        expect(input.toolResults).toMatchObject([
          { toolCallId: "provider-create-1", name: "nodes.create", status: "changed" },
        ]);
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-create-2",
              name: "nodes.create",
              arguments: {
                ...normalizedArguments,
                worldPosition: { x: 320, y: 90 },
                expectedRevision: 8,
              },
            },
          ],
        };
      },
      (input) => {
        expect(input.toolResults).toMatchObject([
          { toolCallId: "provider-create-1", name: "nodes.create", status: "changed" },
          { toolCallId: "provider-create-2", name: "nodes.create", status: "failed" },
        ]);
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-create-1-retry",
              name: "nodes.create",
              arguments: { ...normalizedArguments, expectedRevision: 8 },
            },
          ],
        };
      },
      (input) => {
        expect(input.toolResults).toMatchObject([
          { toolCallId: "provider-create-1", name: "nodes.create", status: "changed" },
          { toolCallId: "provider-create-2", name: "nodes.create", status: "failed" },
          {
            toolCallId: "provider-create-1-retry",
            name: "nodes.create",
            status: "changed",
          },
        ]);
        return { status: "completed", reply: "已保留第一个标题，并按修正说明结束。" };
      },
    ]);
    const internalToolCallIds = ["internal-create-1", "internal-create-2"];
    const worker = createTurnWorker(database, model, {
      editorToolCallId: () => internalToolCallIds.shift() ?? "unexpected-tool-call",
    });

    await expect(worker.processTurn(turnAcceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select(["tool_call_id", "provider_tool_call_id", "name", "arguments", "status"])
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      tool_call_id: "internal-create-1",
      provider_tool_call_id: "provider-create-1",
      name: "nodes.create",
      arguments: normalizedArguments,
      status: "requested",
    });
    const requestedEvent = (await application.listEvents(documentRef)).find(
      (event) => event.eventType === "tool_call.requested",
    );
    expect(requestedEvent).toMatchObject({
      payload: { toolCall: { toolCallId: "internal-create-1", arguments: normalizedArguments } },
    });
    if (
      !requestedEvent ||
      !("argumentsHash" in requestedEvent.payload) ||
      typeof requestedEvent.payload.argumentsHash !== "string"
    ) {
      throw new Error("Expected the normalized editor tool arguments hash.");
    }

    const result: AgentEditorToolResult = {
      toolCallId: "internal-create-1",
      name: "nodes.create",
      status: "changed",
      summary: "已创建素材节点。",
      data: {
        documentRevision: 8,
        previousDocumentRevision: 7,
        targetIds: ["node-created"],
      },
    };
    const receipt: AgentExecutionReceipt = {
      documentRef,
      toolCallId: "internal-create-1",
      batchId: "batch-create-1",
      fencingToken,
      argumentsHash: requestedEvent.payload.argumentsHash,
      expectedRevision: 7,
      beforeRevision: 7,
      afterRevision: 8,
      result,
      commit: { commitId: "commit-create-1", revision: 42 },
    };
    const receiptCommand = {
      protocolVersion: 1,
      commandId: "submit-create-receipt",
      commandType: "tool.receipt",
      documentRef,
      conversationId,
      payload: { turnId: turnAcceptance.turnId, receipt },
    } as const;
    await expect(application.execute(receiptCommand)).resolves.toMatchObject({
      status: "accepted",
      turnId: turnAcceptance.turnId,
      batchId: "batch-create-1",
    });
    await expect(
      database.selectFrom("agent_execution_receipts").selectAll().execute(),
    ).resolves.toHaveLength(1);
    await expect(
      database.selectFrom("agent_execution_batches").selectAll().executeTakeFirstOrThrow(),
    ).resolves.toMatchObject({
      batch_id: "batch-create-1",
      turn_id: turnAcceptance.turnId,
      source: "agent",
      status: "active",
      committed_effect_count: 1,
    });

    await expect(
      application.execute({ ...receiptCommand, commandId: "repeat-create-receipt" }),
    ).resolves.toMatchObject({
      status: "duplicate",
      turnId: turnAcceptance.turnId,
      batchId: "batch-create-1",
    });
    await expect(
      application.execute({
        ...receiptCommand,
        commandId: "conflicting-create-receipt",
        payload: {
          ...receiptCommand.payload,
          receipt: { ...receipt, argumentsHash: "f".repeat(64) },
        },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Execution Receipt conflicts with the persisted receipt.",
    });
    expect(
      (await application.listEvents(documentRef)).filter(
        (event) => event.eventType === "batch.effect_committed",
      ),
    ).toHaveLength(1);
    await expect(worker.processTurn(turnAcceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    const failedResult: AgentEditorToolResult = {
      toolCallId: "internal-create-2",
      name: "nodes.create",
      status: "failed",
      summary: "第二个标题创建失败。",
      data: {
        documentRevision: 8,
        error: { code: "document_commit_failed", message: "host save failed" },
      },
    };
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "submit-second-create-failure",
        commandType: "tool.result",
        documentRef,
        conversationId,
        payload: { turnId: turnAcceptance.turnId, result: failedResult },
      }),
    ).resolves.toMatchObject({
      status: "accepted",
      turnId: turnAcceptance.turnId,
      batchId: "batch-create-1",
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["status", "batch_id"])
        .where("turn_id", "=", turnAcceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "partially_completed", batch_id: "batch-create-1" });
    await expect(
      database
        .selectFrom("agent_execution_batches")
        .select(["status", "committed_effect_count"])
        .where("batch_id", "=", "batch-create-1")
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "partially_completed", committed_effect_count: 1 });
    expect((await application.listEvents(documentRef)).at(-1)).toMatchObject({
      eventType: "turn.partially_completed",
      turnId: turnAcceptance.turnId,
      batchId: "batch-create-1",
      payload: {
        status: "partially_completed",
        completed: [{ toolCallId: "internal-create-1", name: "nodes.create" }],
        incomplete: [{ toolCallId: "internal-create-2", name: "nodes.create" }],
        error: { code: "document_commit_failed", message: "host save failed" },
      },
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "continue-partial-create-turn",
        commandType: "turn.continue",
        documentRef,
        conversationId,
        payload: {
          turnId: turnAcceptance.turnId,
          batchId: "batch-create-1",
          content: "不要再创建第二个标题，保留第一个。",
        },
      }),
    ).resolves.toMatchObject({
      status: "accepted",
      turnId: turnAcceptance.turnId,
      batchId: "batch-create-1",
    });
    await expect(worker.processTurn(turnAcceptance.turnId)).resolves.toEqual({
      status: "completed",
    });
    await expect(
      database
        .selectFrom("agent_editor_tool_calls")
        .select("tool_call_id")
        .where("turn_id", "=", turnAcceptance.turnId)
        .execute(),
    ).resolves.toHaveLength(2);
    await expect(
      database
        .selectFrom("agent_execution_batches")
        .select("batch_id")
        .where("turn_id", "=", turnAcceptance.turnId)
        .execute(),
    ).resolves.toEqual([{ batch_id: "batch-create-1" }]);
    expect(
      (await application.listEvents(documentRef)).filter(
        (event) => event.eventType === "tool_call.requested",
      ),
    ).toHaveLength(2);
  });

  it("stops a turn for reconciliation when a recovered canvas write has no certain receipt", async () => {
    const application = createApplication();
    const documentRef = "document-reconciliation";
    const conversationId = "conversation-reconciliation";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-reconciliation-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const lease = await application.execute({
      protocolVersion: 1,
      commandId: "acquire-reconciliation-owner",
      commandType: "write_lease.acquire",
      documentRef,
      conversationId,
      payload: { ownerId: "editor-reconciliation" },
    });
    const fencingToken = lease.writeLease?.fencingToken;
    if (!fencingToken) throw new Error("Expected a write execution lease.");
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-reconciliation-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "移动标题" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "provider-reconciliation-move",
              name: "nodes.move",
              arguments: {
                targetIds: ["title-1"],
                delta: { x: 20, y: 10 },
                expectedRevision: 7,
                fencingToken,
              },
            },
          ],
        },
      ]),
      { editorToolCallId: () => "internal-reconciliation-move" },
    );
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    await boss.deleteAllJobs(TURN_WAKEUP_QUEUE);

    const result: AgentEditorToolResult = {
      toolCallId: "internal-reconciliation-move",
      name: "nodes.move",
      status: "reconciliation_required",
      summary: "无法证明恢复前的画布写入是否已经提交。",
      data: {
        documentRevision: 7,
        error: {
          code: "execution_receipt_unknown",
          message: "The host commit outcome is unknown.",
        },
      },
    };
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "submit-reconciliation-result",
        commandType: "tool.result",
        documentRef,
        conversationId,
        payload: { turnId: acceptance.turnId, result },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: acceptance.turnId });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "reconciliation_required" });
    expect((await application.listEvents(documentRef)).slice(-2)).toMatchObject([
      { eventType: "tool_call.failed", payload: { result } },
      {
        eventType: "turn.reconciliation_required",
        payload: {
          status: "reconciliation_required",
          toolCallId: result.toolCallId,
          summary: result.summary,
        },
      },
    ]);
    await expect(boss.findJobs(TURN_WAKEUP_QUEUE)).resolves.toEqual([]);
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "already_terminal",
    });
    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "repeat-reconciliation-result",
        commandType: "tool.result",
        documentRef,
        conversationId,
        payload: { turnId: acceptance.turnId, result },
      }),
    ).resolves.toMatchObject({
      status: "rejected",
      reason: "Agent turn is not awaiting this editor tool result.",
    });
  });

  it("persists and approves one exact Action Proposal before reissuing the original tool call", async () => {
    const application = createApplication();
    const documentRef = "document-approval";
    const conversationId = "conversation-approval";
    await application.execute({
      protocolVersion: 1,
      commandId: "create-approval-conversation",
      commandType: "conversation.create",
      documentRef,
      conversationId,
      payload: {},
    });
    const leaseAcceptance = await application.execute({
      protocolVersion: 1,
      commandId: "approval-lease",
      commandType: "write_lease.acquire",
      documentRef,
      conversationId,
      payload: { ownerId: "editor-owner" },
    });
    const fencingToken = leaseAcceptance.writeLease?.fencingToken;
    if (!fencingToken) throw new Error("Expected a write execution lease.");
    const turnAcceptance = await application.execute({
      protocolVersion: 1,
      commandId: "approval-turn",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "删除循环泵" },
    });
    if (!turnAcceptance.turnId) throw new Error("Expected an Agent turn.");
    const model = createScriptedAgentModel([
      {
        status: "continue",
        toolCalls: [
          {
            toolCallId: "provider-delete-1",
            name: "nodes.delete",
            arguments: {
              targetIds: ["node-1"],
              expectedRevision: 7,
              fencingToken,
            },
          },
        ],
      },
    ]);
    const worker = createTurnWorker(database, model, {
      editorToolCallId: () => "internal-delete-1",
    });
    await expect(worker.processTurn(turnAcceptance.turnId)).resolves.toEqual({
      status: "awaiting_tool_result",
    });
    const proposal: ActionProposal = {
      proposalId: "proposal-delete-1",
      toolCallId: "internal-delete-1",
      toolName: "nodes.delete",
      arguments: {
        targetIds: ["node-1"],
        expectedRevision: 7,
        fencingToken,
      },
      targetIds: ["node-1"],
      impact: {
        affectedObjectCount: 1,
        documentObjectCount: 4,
        documentFraction: 0.25,
        summary: "将删除 1 个对象。",
      },
      documentRevision: 7,
    };

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "request-delete-approval",
        commandType: "tool.request_approval",
        documentRef,
        conversationId,
        payload: { turnId: turnAcceptance.turnId, proposal },
      }),
    ).resolves.toMatchObject({ status: "accepted", turnId: turnAcceptance.turnId });
    await expect(
      database
        .selectFrom("agent_approval_proposals")
        .select([
          "proposal_id",
          "tool_call_id",
          "tool_name",
          "arguments",
          "target_ids",
          "impact",
          "document_revision",
          "decision",
        ])
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      proposal_id: "proposal-delete-1",
      tool_call_id: "internal-delete-1",
      tool_name: "nodes.delete",
      arguments: proposal.arguments,
      target_ids: ["node-1"],
      impact: proposal.impact,
      document_revision: 7,
      decision: "pending",
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", turnAcceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "awaiting_approval" });

    const approval = {
      protocolVersion: 1,
      commandId: "approve-delete",
      commandType: "tool.resolve_approval",
      documentRef,
      conversationId,
      payload: {
        turnId: turnAcceptance.turnId,
        proposalId: "proposal-delete-1",
        decision: "approved",
        documentRevision: 7,
      },
    } as const;
    await expect(application.execute(approval)).resolves.toMatchObject({
      status: "accepted",
      turnId: turnAcceptance.turnId,
    });
    await expect(application.execute(approval)).resolves.toMatchObject({ status: "duplicate" });
    await expect(
      database
        .selectFrom("agent_approval_proposals")
        .select(["decision", "resolved_at"])
        .executeTakeFirstOrThrow(),
    ).resolves.toMatchObject({ decision: "approved", resolved_at: expect.any(Date) });

    const events = await application.listEvents(documentRef);
    expect(
      events
        .filter((event) => event.eventType.startsWith("tool_call."))
        .map((event) => event.eventType),
    ).toEqual([
      "tool_call.requested",
      "tool_call.approval_requested",
      "tool_call.approval_resolved",
      "tool_call.requested",
    ]);
    expect(events.at(-2)).toMatchObject({
      eventType: "tool_call.requested",
      payload: {
        approvedProposalId: "proposal-delete-1",
        toolCall: {
          toolCallId: "internal-delete-1",
          name: "nodes.delete",
          arguments: proposal.arguments,
        },
      },
    });
  });

  it("pauses at the model continuation boundary and resumes the same turn and batch once", async () => {
    const application = createApplication({
      budgetLimits: { modelContinuations: 2, toolCalls: 60, runtimeMs: 600_000 },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-model-budget-conversation",
      commandType: "conversation.create",
      documentRef: "document-model-budget",
      conversationId: "conversation-model-budget",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-model-budget-turn",
      commandType: "turn.start",
      documentRef: "document-model-budget",
      conversationId: "conversation-model-budget",
      payload: { content: "执行一个长任务" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    await database
      .updateTable("agent_turns")
      .set({ batch_id: "batch-model-budget" })
      .where("turn_id", "=", acceptance.turnId)
      .executeTakeFirstOrThrow();
    const modelSettings: Array<{ thinkingMode: string; reasoningEffort: string }> = [];
    const model = createScriptedAgentModel([
      (input) => {
        modelSettings.push(input.thinkingSettings);
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "model-budget-plan",
              name: "plan.replace",
              arguments: {
                steps: [{ stepId: "work", title: "执行任务", status: "in_progress" }],
              },
            },
          ],
        };
      },
      (input) => {
        modelSettings.push(input.thinkingSettings);
        return {
          status: "continue",
          toolCalls: [
            {
              toolCallId: "model-budget-progress",
              name: "plan.update_step",
              arguments: { stepId: "work", status: "completed" },
            },
          ],
        };
      },
      (input) => {
        modelSettings.push(input.thinkingSettings);
        return { status: "completed", reply: "任务已经完成。" };
      },
    ]);
    const worker = createTurnWorker(database, model);

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({
      status: "awaiting_continue",
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["status", "budget_model_used", "batch_id"])
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      status: "awaiting_continue",
      budget_model_used: 2,
      batch_id: "batch-model-budget",
    });
    expect((await application.listEvents("document-model-budget")).at(-1)).toMatchObject({
      eventType: "turn.waiting",
      turnId: acceptance.turnId,
      batchId: "batch-model-budget",
      payload: {
        status: "awaiting_continue",
        budget: { exhausted: "model_continuations", used: 2, limit: 2 },
        summary: expect.any(String),
      },
    });

    await expect(
      application.execute({
        protocolVersion: 1,
        commandId: "continue-over-server-limit",
        commandType: "turn.continue",
        documentRef: "document-model-budget",
        conversationId: "conversation-model-budget",
        payload: {
          turnId: acceptance.turnId,
          batchId: "batch-model-budget",
          budget: { modelContinuations: 3, toolCalls: 60, runtimeMs: 600_000 },
        },
      }),
    ).resolves.toMatchObject({ status: "rejected", turnId: acceptance.turnId });
    const continueCommand = {
      protocolVersion: 1,
      commandId: "continue-model-budget",
      commandType: "turn.continue",
      documentRef: "document-model-budget",
      conversationId: "conversation-model-budget",
      payload: {
        turnId: acceptance.turnId,
        batchId: "batch-model-budget",
        budget: { modelContinuations: 2, toolCalls: 60, runtimeMs: 600_000 },
      },
    } as const;
    await expect(application.execute(continueCommand)).resolves.toMatchObject({
      status: "accepted",
      turnId: acceptance.turnId,
      batchId: "batch-model-budget",
    });
    await expect(application.execute(continueCommand)).resolves.toMatchObject({
      status: "duplicate",
      turnId: acceptance.turnId,
      batchId: "batch-model-budget",
    });
    expect(
      (await application.listEvents("document-model-budget")).filter(
        (event) => event.eventType === "turn.continued",
      ),
    ).toHaveLength(1);
    await database
      .updateTable("agent_conversations")
      .set({ thinking_mode: "disabled", reasoning_effort: "max" })
      .where("document_ref", "=", "document-model-budget")
      .where("conversation_id", "=", "conversation-model-budget")
      .executeTakeFirstOrThrow();
    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });
    expect(modelSettings).toEqual([
      { thinkingMode: "enabled", reasoningEffort: "high" },
      { thinkingMode: "enabled", reasoningEffort: "high" },
      { thinkingMode: "enabled", reasoningEffort: "high" },
    ]);
  });

  it("pauses after the last allowed tool call without starting another model continuation", async () => {
    const application = createApplication({
      budgetLimits: { modelContinuations: 24, toolCalls: 2, runtimeMs: 600_000 },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-tool-budget-conversation",
      commandType: "conversation.create",
      documentRef: "document-tool-budget",
      conversationId: "conversation-tool-budget",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-tool-budget-turn",
      commandType: "turn.start",
      documentRef: "document-tool-budget",
      conversationId: "conversation-tool-budget",
      payload: { content: "创建并更新计划" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const generate = vi.fn().mockResolvedValue({
      status: "continue",
      toolCalls: [
        {
          toolCallId: "tool-budget-plan",
          name: "plan.replace",
          arguments: {
            steps: [{ stepId: "work", title: "执行任务", status: "in_progress" }],
          },
        },
        {
          toolCallId: "tool-budget-finish",
          name: "plan.update_step",
          arguments: { stepId: "work", status: "completed" },
        },
      ],
    });

    await expect(
      createTurnWorker(database, createFakeAgentModel(generate)).processTurn(acceptance.turnId),
    ).resolves.toEqual({ status: "awaiting_continue" });
    expect(generate).toHaveBeenCalledTimes(1);
    expect((await application.listEvents("document-tool-budget")).at(-1)).toMatchObject({
      eventType: "turn.waiting",
      payload: {
        budget: { exhausted: "tool_calls", used: 2, limit: 2 },
      },
    });
  });

  it("pauses when cumulative running time reaches the configured boundary", async () => {
    let now = new Date("2026-07-30T08:00:00.000Z");
    const clock = () => now;
    const application = createApplication({
      clock,
      budgetLimits: { modelContinuations: 24, toolCalls: 60, runtimeMs: 10 },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-time-budget-conversation",
      commandType: "conversation.create",
      documentRef: "document-time-budget",
      conversationId: "conversation-time-budget",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-time-budget-turn",
      commandType: "turn.start",
      documentRef: "document-time-budget",
      conversationId: "conversation-time-budget",
      payload: { content: "执行耗时任务" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const model = createFakeAgentModel(() => {
      now = new Date(now.getTime() + 10);
      return { status: "continue", toolCalls: [] };
    });

    await expect(
      createTurnWorker(database, model, { clock }).processTurn(acceptance.turnId),
    ).resolves.toEqual({ status: "awaiting_continue" });
    expect((await application.listEvents("document-time-budget")).at(-1)).toMatchObject({
      eventType: "turn.waiting",
      payload: {
        budget: { exhausted: "runtime_ms", used: 10, limit: 10 },
      },
    });
  });

  it("aborts a model call when it consumes the remaining runtime budget", async () => {
    const application = createApplication({
      budgetLimits: { modelContinuations: 24, toolCalls: 60, runtimeMs: 150 },
    });
    await application.execute({
      protocolVersion: 1,
      commandId: "create-hard-timeout-conversation",
      commandType: "conversation.create",
      documentRef: "document-hard-timeout",
      conversationId: "conversation-hard-timeout",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-hard-timeout-turn",
      commandType: "turn.start",
      documentRef: "document-hard-timeout",
      conversationId: "conversation-hard-timeout",
      payload: { content: "执行不会自行结束的任务" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    let modelSignal: AbortSignal | undefined;
    const model = createFakeAgentModel((input) => {
      modelSignal = input.signal;
      return new Promise(() => undefined);
    });

    await expect(createTurnWorker(database, model).processTurn(acceptance.turnId)).resolves.toEqual(
      {
        status: "awaiting_continue",
      },
    );
    expect(modelSignal?.aborted).toBe(true);
    expect((await application.listEvents("document-hard-timeout")).at(-1)).toMatchObject({
      eventType: "turn.waiting",
      payload: {
        budget: { exhausted: "runtime_ms", used: expect.any(Number), limit: 150 },
      },
    });
  });

  it("retries an interrupted stream with a new attempt without joining their content", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-retry-conversation",
      commandType: "conversation.create",
      documentRef: "document-retry",
      conversationId: "conversation-retry",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-retry-turn",
      commandType: "turn.start",
      documentRef: "document-retry",
      conversationId: "conversation-retry",
      payload: { content: "重试回答" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const attempts = ["attempt-old", "attempt-new"];
    const model = createScriptedAgentModel([
      async (_input, stream) => {
        await stream.emit({ kind: "assistant", text: "旧片段" });
        throw new Error("stream interrupted");
      },
      async (_input, stream) => {
        await stream.emit({ kind: "assistant", text: "新回复" });
        return { status: "completed", reply: "新回复" };
      },
    ]);
    const worker = createTurnWorker(database, model, { attemptId: () => attempts.shift()! });

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });
    const completed = (await application.listEvents("document-retry")).filter(
      (event) => event.eventType === "content_block.completed",
    );
    expect(completed).toHaveLength(1);
    expect(completed[0]?.payload).toEqual({
      blockId: `${acceptance.turnId}:assistant`,
      attemptId: "attempt-new",
      kind: "assistant",
      text: "新回复",
    });
    await expect(
      database
        .selectFrom("agent_content_blocks")
        .select(["attempt_id", "status", "text"])
        .where("turn_id", "=", acceptance.turnId)
        .orderBy("attempt_id")
        .execute(),
    ).resolves.toEqual([
      { attempt_id: "attempt-new", status: "completed", text: "新回复" },
      { attempt_id: "attempt-old", status: "interrupted", text: "旧片段" },
    ]);
  });

  it("retries when completed content differs from the model's streamed content", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-mismatched-content-conversation",
      commandType: "conversation.create",
      documentRef: "document-mismatched-content",
      conversationId: "conversation-mismatched-content",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-mismatched-content-turn",
      commandType: "turn.start",
      documentRef: "document-mismatched-content",
      conversationId: "conversation-mismatched-content",
      payload: { content: "保持原始内容" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const attempts = ["attempt-mismatch", "attempt-consistent"];
    const model = createScriptedAgentModel([
      async (_input, stream) => {
        await stream.emit({ kind: "assistant", text: "实际流内容" });
        return { status: "completed", reply: "不一致的完成内容" };
      },
      async (_input, stream) => {
        await stream.emit({ kind: "assistant", text: "一致内容" });
        return { status: "completed", reply: "一致内容" };
      },
    ]);

    await expect(
      createTurnWorker(database, model, { attemptId: () => attempts.shift()! }).processTurn(
        acceptance.turnId,
      ),
    ).resolves.toEqual({ status: "completed" });
    const completed = (await application.listEvents("document-mismatched-content")).filter(
      (event) => event.eventType === "content_block.completed",
    );
    expect(completed).toHaveLength(1);
    expect(completed[0]?.payload).toEqual({
      blockId: `${acceptance.turnId}:assistant`,
      attemptId: "attempt-consistent",
      kind: "assistant",
      text: "一致内容",
    });
  });

  it("resumes a running turn without inventing reasoning", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-running-conversation",
      commandType: "conversation.create",
      documentRef: "document-running",
      conversationId: "conversation-running",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-running-turn",
      commandType: "turn.start",
      documentRef: "document-running",
      conversationId: "conversation-running",
      payload: { content: "仅返回最终回复" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    await database
      .updateTable("agent_turns")
      .set({ status: "running" })
      .where("turn_id", "=", acceptance.turnId)
      .executeTakeFirstOrThrow();
    const model = createScriptedAgentModel([
      (input) => {
        expect(input.userMessage).toBe("仅返回最终回复");
        return { status: "completed", reply: "这是最终回复。" };
      },
    ]);

    await expect(
      createTurnWorker(database, model, { attemptId: () => "attempt-running" }).processTurn(
        acceptance.turnId,
      ),
    ).resolves.toEqual({ status: "completed" });
    const events = await application.listEvents("document-running");
    expect(events.filter((event) => event.eventType === "turn.started")).toEqual([]);
    expect(
      events
        .filter((event) => event.eventType === "content_block.completed")
        .map((event) => event.payload),
    ).toEqual([
      {
        blockId: `${acceptance.turnId}:assistant`,
        attemptId: "attempt-running",
        kind: "assistant",
        text: "这是最终回复。",
      },
    ]);
  });

  it("persists a public model error and fails the turn", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-failed-conversation",
      commandType: "conversation.create",
      documentRef: "document-failed",
      conversationId: "conversation-failed",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-failed-turn",
      commandType: "turn.start",
      documentRef: "document-failed",
      conversationId: "conversation-failed",
      payload: { content: "触发确定失败" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        {
          status: "failed",
          error: { code: "model_rejected", message: "模型无法处理该请求。" },
        },
      ]),
    );

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "failed" });
    const events = await application.listEvents("document-failed");
    expect(events.filter((event) => event.eventType === "content_block.completed")).toEqual([]);
    expect(events.at(-1)).toMatchObject({
      eventType: "turn.failed",
      turnId: acceptance.turnId,
      payload: {
        status: "failed",
        error: { code: "model_rejected", message: "模型无法处理该请求。" },
      },
    });
    await expect(
      database
        .selectFrom("agent_turns")
        .select("status")
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "failed" });
  });

  it("converts a thrown model error into a public failed terminal event", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-thrown-model-conversation",
      commandType: "conversation.create",
      documentRef: "document-thrown-model",
      conversationId: "conversation-thrown-model",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-thrown-model-turn",
      commandType: "turn.start",
      documentRef: "document-thrown-model",
      conversationId: "conversation-thrown-model",
      payload: { content: "触发模型异常" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([
        async () => {
          throw new Error("private provider detail");
        },
      ]),
    );

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "failed" });
    const events = await application.listEvents("document-thrown-model");
    expect(events.at(-1)).toMatchObject({
      eventType: "turn.failed",
      payload: {
        status: "failed",
        error: {
          code: "model_error",
          message: "The model could not generate a reply.",
        },
      },
    });
    expect(JSON.stringify(events.at(-1))).not.toContain("private provider detail");
  });

  it("does not retry a deterministic model request failure", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-invalid-model-conversation",
      commandType: "conversation.create",
      documentRef: "document-invalid-model",
      conversationId: "conversation-invalid-model",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-invalid-model-turn",
      commandType: "turn.start",
      documentRef: "document-invalid-model",
      conversationId: "conversation-invalid-model",
      payload: { content: "触发不可重试参数错误" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const observedSettings: Array<{ thinkingMode: string; reasoningEffort: string }> = [];
    const generate = vi.fn(async (input) => {
      observedSettings.push(input.thinkingSettings);
      throw new AgentModelError(
        "model_invalid_parameters",
        "The model request parameters were rejected.",
        false,
      );
    });
    const sleep = vi.fn(async () => undefined);

    await expect(
      createTurnWorker(database, createFakeAgentModel(generate), {
        maxModelAttempts: 3,
        sleep,
      }).processTurn(acceptance.turnId),
    ).resolves.toEqual({ status: "failed" });
    expect(generate).toHaveBeenCalledOnce();
    expect(observedSettings).toEqual([{ thinkingMode: "enabled", reasoningEffort: "high" }]);
    expect(sleep).not.toHaveBeenCalled();
    expect((await application.listEvents("document-invalid-model")).at(-1)).toMatchObject({
      eventType: "turn.failed",
      payload: {
        error: {
          code: "model_invalid_parameters",
          message: "The model request parameters were rejected.",
        },
      },
    });
  });

  it("backs off retryable model failures and starts a new attempt", async () => {
    const application = createApplication();
    await application.execute({
      protocolVersion: 1,
      commandId: "create-backoff-conversation",
      commandType: "conversation.create",
      documentRef: "document-backoff",
      conversationId: "conversation-backoff",
      payload: {},
    });
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-backoff-turn",
      commandType: "turn.start",
      documentRef: "document-backoff",
      conversationId: "conversation-backoff",
      payload: { content: "重试临时模型故障" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const seenAttempts: string[] = [];
    let invocation = 0;
    const model = createFakeAgentModel(async (input, stream) => {
      seenAttempts.push(input.attemptId);
      invocation += 1;
      if (invocation < 3) {
        throw new AgentModelError(
          "model_service_unavailable",
          "The model service is temporarily unavailable.",
          true,
        );
      }
      await stream.emit({ kind: "assistant", text: "第三次成功" });
      return { status: "completed", reply: "第三次成功" };
    });
    const attempts = ["attempt-backoff-1", "attempt-backoff-2", "attempt-backoff-3"];
    const sleep = vi.fn(async () => undefined);

    await expect(
      createTurnWorker(database, model, {
        maxModelAttempts: 3,
        attemptId: () => attempts.shift()!,
        modelRetryBaseDelayMs: 250,
        modelRetryMaxDelayMs: 300,
        sleep,
      }).processTurn(acceptance.turnId),
    ).resolves.toEqual({ status: "completed" });
    expect(seenAttempts).toEqual(["attempt-backoff-1", "attempt-backoff-2", "attempt-backoff-3"]);
    expect(sleep.mock.calls).toEqual([[250], [300]]);
  });

  it("backfills legacy event correlation before enforcing non-null columns", async () => {
    await relaxEventCorrelation(database);
    await sql`
      insert into agent_events (
        event_id,
        event_type,
        document_ref,
        conversation_id,
        occurred_at,
        causation_id,
        correlation_id,
        payload
      ) values (
        'legacy-event',
        'conversation.created',
        'document-legacy',
        'conversation-legacy',
        now(),
        null,
        null,
        '{}'::jsonb
      )
    `.execute(database);

    await requireEventCorrelation(database);

    await expect(
      database
        .selectFrom("agent_events")
        .select(["causation_id", "correlation_id"])
        .where("event_id", "=", "legacy-event")
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      causation_id: "legacy-event",
      correlation_id: "legacy-event",
    });
  });

  it("backfills malformed JSONB arrays and rejects the legacy object encoding", async () => {
    const application = createApplication();
    await createConversation(application, "conversation-jsonb-migration");
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-jsonb-migration-turn",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-jsonb-migration",
      payload: { content: "检查 JSONB 数组迁移" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const turnId = acceptance.turnId;

    const rollback = new Error("Rollback JSONB array migration test.");
    await expect(
      database.transaction().execute(async (transaction) => {
        await relaxJsonbArrayConstraints(transaction);
        await sql`
          update agent_turns
          set
            pending_plan_tool_calls = '{}'::jsonb,
            status = 'running',
            runtime_started_at = now()
          where turn_id = ${turnId}
        `.execute(transaction);
        await enforceJsonbArrays(transaction);

        await expect(
          transaction
            .selectFrom("agent_turns")
            .select(["pending_plan_tool_calls", "status", "runtime_started_at"])
            .where("turn_id", "=", turnId)
            .executeTakeFirstOrThrow(),
        ).resolves.toEqual({
          pending_plan_tool_calls: [],
          status: "queued",
          runtime_started_at: null,
        });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    await expect(
      sql`
        update agent_turns
        set pending_plan_tool_calls = '{}'::jsonb
        where turn_id = ${turnId}
      `.execute(database),
    ).rejects.toThrow();
  });

  it("backfills legacy conversation projections and created event titles", async () => {
    const rollback = new Error("Rollback conversation management migration test.");
    await expect(
      database.transaction().execute(async (transaction) => {
        const migrationDatabase = transaction as unknown as Kysely<AgentDatabase>;
        await rollbackConversationThinkingSettings(migrationDatabase);
        await rollbackConversationManagement(migrationDatabase);
        await sql`
          insert into agent_conversations (document_ref, conversation_id, created_at)
          values ('document-legacy', 'conversation-legacy', '2026-07-30T08:00:00.000Z')
        `.execute(transaction);
        await sql`
          insert into agent_events (
            event_id,
            event_type,
            document_ref,
            conversation_id,
            occurred_at,
            causation_id,
            correlation_id,
            payload
          ) values (
            'legacy-conversation-created',
            'conversation.created',
            'document-legacy',
            'conversation-legacy',
            '2026-07-30T08:00:00.000Z',
            'legacy-command',
            'conversation-legacy',
            '{}'::jsonb
          )
        `.execute(transaction);

        await applyConversationManagement(migrationDatabase);

        await expect(
          transaction
            .selectFrom("agent_conversations")
            .select(["title", "title_source", "state", "last_used_at", "updated_at"])
            .executeTakeFirstOrThrow(),
        ).resolves.toEqual({
          title: "新会话",
          title_source: "placeholder",
          state: "active",
          last_used_at: new Date("2026-07-30T08:00:00.000Z"),
          updated_at: new Date("2026-07-30T08:00:00.000Z"),
        });
        await expect(
          transaction
            .selectFrom("agent_events")
            .select("payload")
            .where("event_id", "=", "legacy-conversation-created")
            .executeTakeFirstOrThrow(),
        ).resolves.toEqual({ payload: { title: "新会话" } });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it("deletes a complete Agent aggregate at the 24-hour retention boundary exactly once", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    const terminalAt = new Date("2026-08-10T12:00:00.000Z");
    const application = createApplication({ clock: () => terminalAt });
    const documentRef = "document-retention-complete";
    const conversationId = "conversation-retention-complete";
    await createConversation(application, conversationId, documentRef);
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-retention-complete",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "需要被清理的内容" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const turnId = acceptance.turnId;

    await sql`
      update agent_turns
      set status = 'completed', terminal_at = ${terminalAt}
      where turn_id = ${turnId}
    `.execute(database);
    await sql`
      insert into agent_content_blocks (
        block_id, attempt_id, document_ref, conversation_id, turn_id, kind, status, text,
        created_at, updated_at, completed_at
      ) values (
        'retention-block', 'retention-attempt', ${documentRef}, ${conversationId}, ${turnId},
        'assistant', 'completed', 'private content', ${terminalAt}, ${terminalAt}, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_plan_versions (plan_id, turn_id, version, change, steps, created_at)
      values ('retention-plan', ${turnId}, 1, 'created', '[]'::jsonb, ${terminalAt})
    `.execute(database);
    await sql`
      insert into agent_plan_tool_calls (
        tool_call_id, turn_id, attempt_id, name, arguments, plan_version, created_at
      ) values (
        'retention-plan-call', ${turnId}, 'retention-attempt', 'plan.replace', '{}'::jsonb, 1,
        ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_editor_tool_calls (
        tool_call_id, provider_tool_call_id, turn_id, attempt_id, name, arguments,
        arguments_hash, status, result, created_at, updated_at
      ) values (
        'retention-tool-call', 'retention-provider-call', ${turnId}, 'retention-attempt',
        'nodes.delete', '{}'::jsonb, 'retention-hash', 'completed', '{"ok":true}'::jsonb,
        ${terminalAt}, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_execution_batches (
        batch_id, turn_id, document_ref, source, status, committed_effect_count,
        created_at, updated_at
      ) values (
        'retention-batch', ${turnId}, ${documentRef}, 'agent', 'completed', 1,
        ${terminalAt}, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_execution_receipts (
        document_ref, tool_call_id, turn_id, batch_id, fencing_token, arguments_hash,
        expected_revision, before_revision, after_revision, result, commit_id, commit_revision,
        created_at
      ) values (
        ${documentRef}, 'retention-tool-call', ${turnId}, 'retention-batch', 1,
        'retention-hash', 1, 1, 2, '{"ok":true}'::jsonb, 'retention-commit', 2, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_approval_proposals (
        proposal_id, tool_call_id, turn_id, document_ref, tool_name, arguments, target_ids,
        impact, document_revision, decision, decision_reason, created_at, resolved_at
      ) values (
        'retention-proposal', 'retention-tool-call', ${turnId}, ${documentRef}, 'nodes.delete',
        '{}'::jsonb, '[]'::jsonb, '{}'::jsonb, 1, 'approved', null, ${terminalAt}, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_context_summaries (
        document_ref, conversation_id, summary_text, covered_event_cursor, workspace_revision,
        created_at, updated_at
      ) values (
        ${documentRef}, ${conversationId}, 'private summary', null, 1, ${terminalAt}, ${terminalAt}
      )
    `.execute(database);
    await sql`
      insert into agent_write_leases (
        document_ref, owner_id, owner_conversation_id, fencing_token, expires_at, renewed_at,
        updated_at
      ) values (
        ${documentRef}, 'retention-owner', ${conversationId}, 1,
        ${new Date("2026-08-10T12:00:30.000Z")}, ${terminalAt}, ${terminalAt}
      )
    `.execute(database);

    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 1,
      conversationsDeleted: 1,
      turnsDeleted: 1,
      contentBlocksDeleted: 1,
      planVersionsDeleted: 1,
      planToolCallsDeleted: 1,
      editorToolCallsDeleted: 1,
      batchesDeleted: 1,
      receiptsDeleted: 1,
      proposalsDeleted: 1,
      leasesDeleted: 1,
      contextSummariesDeleted: 1,
    });
    await expect(
      sql<{ remaining: string }>`
        select (
          (select count(*) from agent_document_principals where document_ref = ${documentRef}) +
          (select count(*) from agent_commands where document_ref = ${documentRef}) +
          (select count(*) from agent_conversations where document_ref = ${documentRef}) +
          (select count(*) from agent_turns where document_ref = ${documentRef}) +
          (select count(*) from agent_events where document_ref = ${documentRef}) +
          (select count(*) from agent_content_blocks where document_ref = ${documentRef}) +
          (select count(*) from agent_execution_receipts where document_ref = ${documentRef}) +
          (select count(*) from agent_approval_proposals where document_ref = ${documentRef}) +
          (select count(*) from agent_write_leases where document_ref = ${documentRef}) +
          (select count(*) from agent_context_summaries where document_ref = ${documentRef})
        )::text as remaining
      `.execute(database),
    ).resolves.toMatchObject({ rows: [{ remaining: "0" }] });
    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 0,
      conversationsDeleted: 0,
      turnsDeleted: 0,
    });
    const lateWorker = createTurnWorker(database, createScriptedAgentModel([]));
    await expect(lateWorker.processTurn(turnId)).resolves.toEqual({ status: "already_terminal" });
    const workId = await startPgBossTurnWorker(boss, lateWorker);
    try {
      await vi.waitFor(
        async () => {
          const jobs = await boss.findJobs<{ turnId: string }>(TURN_WAKEUP_QUEUE);
          expect(jobs.some((job) => job.state === "completed" && job.data.turnId === turnId)).toBe(
            true,
          );
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await boss.offWork(TURN_WAKEUP_QUEUE, { id: workId, wait: true });
    }
  });

  it("keeps one persistent cleanup schedule when the Agent Server restarts", async () => {
    await boss.unschedule(AGENT_RETENTION_QUEUE, "hourly-retention");
    await ensureAgentRetentionQueue(boss);
    await scheduleAgentRetentionCleanup(boss);
    const restartedBoss = new PgBoss(container.getConnectionUri());
    await restartedBoss.start();
    try {
      await ensureAgentRetentionQueue(restartedBoss);
      await scheduleAgentRetentionCleanup(restartedBoss);
      await expect(
        restartedBoss.getSchedules(AGENT_RETENTION_QUEUE, "hourly-retention"),
      ).resolves.toHaveLength(1);
    } finally {
      await restartedBoss.stop({ graceful: true, timeout: 10_000 });
      await boss.unschedule(AGENT_RETENTION_QUEUE, "hourly-retention");
    }
  });

  it("deletes every terminal outcome older than 24 hours", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    const terminalAt = new Date("2026-08-10T11:59:59.999Z");
    const statuses = [
      "stopped",
      "failed",
      "partially_completed",
      "reconciliation_required",
    ] as const;
    for (const status of statuses) {
      await createRetentionTurn(`document-retention-${status}`, status, terminalAt);
    }

    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: statuses.length,
      conversationsDeleted: statuses.length,
      turnsDeleted: statuses.length,
    });
  });

  it("records the injected server terminal time when a worker completes an Agent Turn", async () => {
    const terminalAt = new Date("2026-08-10T12:00:00.000Z");
    const documentRef = "document-retention-terminal-time";
    const conversationId = "conversation-retention-terminal-time";
    const application = createApplication({ clock: () => new Date("2026-08-10T11:59:00.000Z") });
    await createConversation(application, conversationId, documentRef);
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-retention-terminal-time",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "完成这个回合" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");
    const worker = createTurnWorker(
      database,
      createScriptedAgentModel([{ status: "completed", reply: "已完成" }]),
      { clock: () => terminalAt },
    );

    await expect(worker.processTurn(acceptance.turnId)).resolves.toEqual({ status: "completed" });
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["status", "terminal_at"])
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "completed", terminal_at: terminalAt });
  });

  it("skips an aggregate while its worker is running and deletes it after completion", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    const terminalAt = new Date("2026-08-10T11:00:00.000Z");
    const documentRef = "document-retention-worker-race";
    const conversationId = "conversation-retention-worker-race";
    const application = createApplication({ clock: () => terminalAt });
    await createConversation(application, conversationId, documentRef);
    const acceptance = await application.execute({
      protocolVersion: 1,
      commandId: "start-retention-worker-race",
      commandType: "turn.start",
      documentRef,
      conversationId,
      payload: { content: "完成后才能清理" },
    });
    if (!acceptance.turnId) throw new Error("Expected turn.start to return a turnId.");

    let signalModelStarted!: () => void;
    const modelStarted = new Promise<void>((resolve) => {
      signalModelStarted = resolve;
    });
    let finishModel!: (result: AgentModelResult) => void;
    const modelResult = new Promise<AgentModelResult>((resolve) => {
      finishModel = resolve;
    });
    const worker = createTurnWorker(
      database,
      createFakeAgentModel(async () => {
        signalModelStarted();
        return modelResult;
      }),
      { clock: () => terminalAt },
    );

    const processing = worker.processTurn(acceptance.turnId);
    await modelStarted;
    try {
      await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject(
        {
          documentsDeleted: 0,
          conversationsDeleted: 0,
          turnsDeleted: 0,
        },
      );
      await expect(
        database
          .selectFrom("agent_turns")
          .select(["status", "terminal_at"])
          .where("turn_id", "=", acceptance.turnId)
          .executeTakeFirstOrThrow(),
      ).resolves.toEqual({ status: "running", terminal_at: null });
    } finally {
      finishModel({ status: "completed", reply: "已完成" });
    }
    await expect(processing).resolves.toEqual({ status: "completed" });
    await expect(
      database
        .selectFrom("agent_turns")
        .select(["status", "terminal_at"])
        .where("turn_id", "=", acceptance.turnId)
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ status: "completed", terminal_at: terminalAt });
    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 1,
      conversationsDeleted: 1,
      turnsDeleted: 1,
    });
  });

  it("deletes an old conversation tombstone that never started an Agent Turn", async () => {
    const deletedAt = new Date("2026-08-10T12:00:00.000Z");
    const now = new Date("2026-08-11T12:00:00.000Z");
    const documentRef = "document-retention-empty-tombstone";
    const conversationId = "conversation-retention-empty-tombstone";
    const application = createApplication({ clock: () => deletedAt });
    await createConversation(application, conversationId, documentRef);
    await application.execute({
      protocolVersion: 1,
      commandId: "delete-retention-empty-tombstone",
      commandType: "conversation.delete",
      documentRef,
      conversationId,
      payload: {},
    });

    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 1,
      conversationsDeleted: 1,
      turnsDeleted: 0,
    });
  });

  it("deletes old orphaned Agent ownership without touching a recent claim", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    await database
      .insertInto("agent_document_principals")
      .values([
        {
          document_ref: "document-retention-orphan-old",
          principal_id: "orphan-owner",
          claimed_at: new Date("2026-08-10T12:00:00.000Z"),
        },
        {
          document_ref: "document-retention-orphan-recent",
          principal_id: "recent-owner",
          claimed_at: new Date("2026-08-10T12:00:00.001Z"),
        },
      ])
      .execute();

    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 1,
      conversationsDeleted: 0,
      turnsDeleted: 0,
    });
    await expect(
      database.selectFrom("agent_document_principals").select("document_ref").execute(),
    ).resolves.toEqual([{ document_ref: "document-retention-orphan-recent" }]);
  });

  it("protects recent, active, waiting, interrupted and lease-owning Agent aggregates", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    const oldTerminalAt = new Date("2026-08-10T11:00:00.000Z");
    const protectedStatuses = [
      "queued",
      "running",
      "awaiting_approval",
      "awaiting_clarification",
      "awaiting_tool_result",
      "awaiting_write_lease",
      "awaiting_continue",
      "interrupted",
    ] as const;
    const protectedDocuments: string[] = [];
    for (const status of protectedStatuses) {
      const documentRef = `document-retention-protected-${status}`;
      protectedDocuments.push(documentRef);
      await createRetentionTurn(documentRef, status, null);
    }
    const recentDocument = "document-retention-recent";
    protectedDocuments.push(recentDocument);
    await createRetentionTurn(recentDocument, "completed", new Date("2026-08-10T12:00:00.001Z"));
    const leasedDocument = "document-retention-active-lease";
    protectedDocuments.push(leasedDocument);
    await createRetentionTurn(leasedDocument, "completed", oldTerminalAt);
    await database
      .insertInto("agent_write_leases")
      .values({
        document_ref: leasedDocument,
        owner_id: "active-owner",
        owner_conversation_id: `${leasedDocument}-conversation`,
        fencing_token: 1,
        expires_at: new Date("2026-08-11T12:00:00.001Z"),
        renewed_at: now,
        updated_at: now,
      })
      .executeTakeFirstOrThrow();

    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 0,
      conversationsDeleted: 0,
      turnsDeleted: 0,
    });
    await expect(
      database
        .selectFrom("agent_document_principals")
        .select("document_ref")
        .orderBy("document_ref")
        .execute(),
    ).resolves.toEqual(
      protectedDocuments.sort().map((documentRef) => ({ document_ref: documentRef })),
    );
  });

  it("rolls back a partial cleanup and succeeds on retry", async () => {
    const now = new Date("2026-08-11T12:00:00.000Z");
    const documentRef = "document-retention-retry";
    await createRetentionTurn(documentRef, "completed", new Date("2026-08-10T11:00:00.000Z"));
    await sql`
      create function fail_retention_conversation_delete() returns trigger
      language plpgsql as $$
      begin
        raise exception 'forced retention failure';
      end;
      $$
    `.execute(database);
    await sql`
      create trigger fail_retention_conversation_delete
      before delete on agent_conversations
      for each row execute function fail_retention_conversation_delete()
    `.execute(database);

    try {
      await expect(runAgentRetentionCleanup(database, { clock: () => now })).rejects.toThrow(
        "forced retention failure",
      );
    } finally {
      await sql`drop trigger fail_retention_conversation_delete on agent_conversations`.execute(
        database,
      );
      await sql`drop function fail_retention_conversation_delete()`.execute(database);
    }
    await expect(
      sql<{
        principal_exists: boolean;
        command_exists: boolean;
        conversation_exists: boolean;
        event_exists: boolean;
      }>`
        select
          exists (
            select 1 from agent_document_principals where document_ref = ${documentRef}
          ) as principal_exists,
          exists (select 1 from agent_commands where document_ref = ${documentRef}) as command_exists,
          exists (
            select 1 from agent_conversations where document_ref = ${documentRef}
          ) as conversation_exists,
          exists (select 1 from agent_events where document_ref = ${documentRef}) as event_exists
      `.execute(database),
    ).resolves.toMatchObject({
      rows: [
        {
          principal_exists: true,
          command_exists: true,
          conversation_exists: true,
          event_exists: true,
        },
      ],
    });
    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 1,
      conversationsDeleted: 1,
      turnsDeleted: 1,
    });
    await expect(runAgentRetentionCleanup(database, { clock: () => now })).resolves.toMatchObject({
      documentsDeleted: 0,
      conversationsDeleted: 0,
      turnsDeleted: 0,
    });
  });
});
