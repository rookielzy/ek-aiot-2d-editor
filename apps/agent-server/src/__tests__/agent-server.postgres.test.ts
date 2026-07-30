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
      "user_message.created",
      "turn.queued",
    ]);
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
});
