import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";

import { sql, type Kysely } from "kysely";

import { createPostgresAgentApplication } from "../application.js";
import { createAgentDatabase, type AgentDatabase } from "../database.js";
import { migrateAgentDatabase } from "../migrate.js";
import {
  down as relaxEventCorrelation,
  up as requireEventCorrelation,
} from "../migrations/002-require-event-correlation.js";
import {
  down as rollbackConversationManagement,
  up as applyConversationManagement,
} from "../migrations/003-conversation-management.js";

const describeDatabase = process.env.AGENT_SERVER_DATABASE_TESTS === "1" ? describe : describe.skip;

describeDatabase("Agent server PostgreSQL application", () => {
  let container: StartedPostgreSqlContainer;
  let database: Kysely<AgentDatabase>;

  beforeAll(async () => {
    const { PostgreSqlContainer } = await import("@testcontainers/postgresql");
    container = await new PostgreSqlContainer("postgres:16.4-alpine").start();
    database = createAgentDatabase(container.getConnectionUri());
    await migrateAgentDatabase(database);
  }, 120_000);

  afterAll(async () => {
    await database?.destroy();
    await container?.stop();
  });

  beforeEach(async () => {
    await database.deleteFrom("agent_events").execute();
    await database.deleteFrom("agent_turns").execute();
    await database.deleteFrom("agent_conversations").execute();
    await database.deleteFrom("agent_commands").execute();
  });

  it("atomically creates a conversation and queues its first user message in cursor order", async () => {
    const application = createPostgresAgentApplication(database);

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
    expect(await database.selectFrom("agent_turns").selectAll().execute()).toHaveLength(1);
  });

  it("returns the existing result for concurrent retries of one commandId", async () => {
    const application = createPostgresAgentApplication(database);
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

  it("projects the conversation lifecycle and requires active turns to stop before deletion", async () => {
    let now = new Date("2026-07-30T08:00:00.000Z");
    const application = createPostgresAgentApplication(database, { clock: () => now });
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
    expect(await database.selectFrom("agent_commands").selectAll().execute()).toHaveLength(8);
  });

  it("deletes an inactive conversation trace and retains its command tombstone", async () => {
    const now = new Date("2026-07-30T08:00:00.000Z");
    const application = createPostgresAgentApplication(database, { clock: () => now });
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
    const application = createPostgresAgentApplication(database);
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
    const application = createPostgresAgentApplication(database, {
      ids: {
        eventId: () => "event-fixed",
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
    expect(await database.selectFrom("agent_events").selectAll().execute()).toHaveLength(1);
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

  it("backfills legacy conversation projections and created event titles", async () => {
    await rollbackConversationManagement(database);
    await sql`
      insert into agent_conversations (document_ref, conversation_id, created_at)
      values ('document-legacy', 'conversation-legacy', '2026-07-30T08:00:00.000Z')
    `.execute(database);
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
    `.execute(database);

    await applyConversationManagement(database);

    await expect(
      database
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
      database
        .selectFrom("agent_events")
        .select("payload")
        .where("event_id", "=", "legacy-conversation-created")
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ payload: { title: "新会话" } });
  });
});
