import Ajv from "ajv";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  PERSISTENT_CANVAS_TOOL_NAMES,
  READ_ONLY_EDITOR_TOOL_NAMES,
  AgentProtocolValidationError,
  agentCapabilitiesSchema,
  agentCapabilitiesV1Schema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentEditorToolCallSchema,
  agentEditorToolResultSchema,
  agentEventSchema,
  agentEventSubscriptionRequestSchema,
  agentPlanToolCallSchema,
  agentToolAffectedObjectCount,
  canvasUnderlaySummarySchema,
  canvasUpdateSettingsToolCallSchema,
  contentDeltaSchema,
  activeContentSnapshotSchema,
  isReadOnlyEditorToolCall,
  negotiateAgentProtocol,
  parseAgentCapabilities,
  parseAgentCapabilitiesV1,
  parseAgentCommand,
  parseAgentCommandV1,
  parseAgentCommandV2,
  parseAgentCommandAcceptance,
  parseAgentEditorToolCall,
  parseAgentEditorToolResult,
  parseAgentEvent,
  parseAgentEventV1,
  parseAgentEventV2,
  parseAgentEventSubscriptionRequest,
  parseAgentPlanToolCall,
  parseAgentStreamItem,
  parseAgentStreamItemV1,
  parseAgentStreamItemV2,
  parseCanvasUnderlaySummary,
  persistentCanvasToolTargetIds,
  projectCanvasUnderlaySummary,
  type AgentEditorToolCall,
} from "../index";

describe("Agent protocol v1/v2", () => {
  it("classifies observation tools as read-only without treating selection changes as reads", () => {
    expect(
      isReadOnlyEditorToolCall({
        toolCallId: "summary-read",
        name: "workspace.get_summary",
        arguments: {},
      }),
    ).toBe(true);
    expect(
      isReadOnlyEditorToolCall({
        toolCallId: "settings-read",
        name: "canvas.get_settings",
        arguments: { fields: ["backgroundColor"] },
      }),
    ).toBe(true);
    expect(
      isReadOnlyEditorToolCall({
        toolCallId: "selection-write",
        name: "selection.set",
        arguments: { targetIds: ["node-1"], expectedRevision: 7 },
      }),
    ).toBe(false);
  });

  it("derives canonical targets and affected-object counts for risk evaluation", () => {
    const move = parseAgentEditorToolCall({
      toolCallId: "move-impact",
      name: "nodes.move",
      arguments: {
        targetIds: ["node-b", "node-a"],
        delta: { x: 1, y: 0 },
        expectedRevision: 7,
        fencingToken: 11,
      },
    });
    const create = parseAgentEditorToolCall({
      toolCallId: "create-impact",
      name: "nodes.create",
      arguments: {
        materialType: "text",
        worldPosition: { x: 10, y: 20 },
        expectedRevision: 7,
        fencingToken: 11,
      },
    });
    const createPipe = parseAgentEditorToolCall({
      toolCallId: "pipe-create-impact",
      name: "pipes.create",
      arguments: {
        points: [
          { x: 10, y: 20 },
          { x: 80, y: 20 },
        ],
        expectedRevision: 7,
        fencingToken: 11,
      },
    });

    expect(persistentCanvasToolTargetIds(move)).toEqual(["node-a", "node-b"]);
    expect(agentToolAffectedObjectCount(move)).toBe(2);
    expect(agentToolAffectedObjectCount(create)).toBe(1);
    expect(agentToolAffectedObjectCount(createPipe)).toBe(1);
  });

  it("accepts a compatible raw-reasoning capability declaration", () => {
    expect(
      parseAgentCapabilities({
        protocolVersion: AGENT_PROTOCOL_VERSION,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: { rawReasoning: true },
      }),
    ).toEqual({
      protocolVersion: 1,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: { rawReasoning: true },
    });
  });

  it.each([
    {
      protocolVersion: 2,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
    },
    {
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: false },
    },
    {
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
      model: "deepseek-v4-pro",
    },
  ])("rejects an incompatible capability declaration", (capabilities) => {
    expect(() => parseAgentCapabilities(capabilities)).toThrowError(/Agent capabilities/);
  });

  it("keeps v1 capabilities closed against v2 thinking fields", () => {
    expect(() =>
      parseAgentCapabilities({
        protocolVersion: 1,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: {
          rawReasoning: true,
          thinking: {
            supportedModes: ["enabled"],
            supportedEfforts: ["high"],
            defaultMode: "enabled",
            defaultEffort: "high",
          },
        },
      }),
    ).toThrowError(/Agent capabilities/);
  });

  it.each([
    { defaultMode: "enabled", defaultEffort: "low" },
    { defaultMode: "enabled", defaultEffort: "high" },
    { defaultMode: "enabled", defaultEffort: "max" },
    { defaultMode: "disabled", defaultEffort: "low" },
    { defaultMode: "disabled", defaultEffort: "high" },
    { defaultMode: "disabled", defaultEffort: "max" },
  ] as const)(
    "accepts v2 thinking capabilities with $defaultMode and $defaultEffort defaults",
    ({ defaultMode, defaultEffort }) => {
      const capabilities = {
        protocolVersion: 2,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: {
          rawReasoning: true,
          thinking: {
            supportedModes: ["enabled", "disabled"],
            supportedEfforts: ["low", "high", "max"],
            defaultMode,
            defaultEffort,
          },
        },
      } as const;

      expect(parseAgentCapabilities(capabilities)).toEqual(capabilities);
      expect(() => parseAgentCapabilitiesV1(capabilities)).toThrowError(/Agent capabilities v1/);
    },
  );

  it("accepts a v2 base capability without thinking settings", () => {
    const capabilities = {
      protocolVersion: 2,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: {},
    } as const;

    expect(parseAgentCapabilities(capabilities)).toEqual(capabilities);
  });

  it("accepts disabled-only v2 thinking without raw reasoning transport", () => {
    const capabilities = {
      protocolVersion: 2,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: {
        thinking: {
          supportedModes: ["disabled"],
          supportedEfforts: ["high"],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    } as const;

    expect(parseAgentCapabilities(capabilities)).toEqual(capabilities);
  });

  it.each([
    {
      capabilities: {
        thinking: {
          supportedModes: [],
          supportedEfforts: ["high"],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        thinking: {
          supportedModes: ["disabled"],
          supportedEfforts: [],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        thinking: {
          supportedModes: ["disabled", "disabled"],
          supportedEfforts: ["high"],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        thinking: {
          supportedModes: ["disabled"],
          supportedEfforts: ["high", "high"],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["automatic"],
          supportedEfforts: ["high"],
          defaultMode: "automatic",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["medium"],
          defaultMode: "enabled",
          defaultEffort: "medium",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "disabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "enabled",
          defaultEffort: "max",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: false,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "enabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "enabled",
          defaultEffort: "high",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "enabled",
        },
      },
    },
    {
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled"],
          supportedEfforts: ["high"],
          defaultMode: "enabled",
          defaultEffort: "high",
          provider: "deepseek",
        },
      },
    },
  ])("rejects an invalid v2 thinking capability %#", ({ capabilities }) => {
    expect(() =>
      parseAgentCapabilities({
        protocolVersion: 2,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities,
      }),
    ).toThrowError(/Agent capabilities/);
  });

  it.each(["low", "high", "max"] as const)(
    "accepts complete v2 conversation settings with %s effort",
    (reasoningEffort) => {
      const settings = { thinkingMode: "enabled", reasoningEffort } as const;
      const command = {
        protocolVersion: 2,
        commandId: "settings-command-1",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: settings,
      } as const;
      const createdEvent = {
        streamItemType: "event",
        protocolVersion: 2,
        eventId: "conversation-created-1",
        cursor: "cursor-1",
        eventType: "conversation.created",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-08-31T08:00:00.000Z",
        causationId: "conversation-create-1",
        correlationId: "conversation-1",
        payload: { title: "设备布局", settings },
      } as const;
      const updatedEvent = {
        ...createdEvent,
        eventId: "conversation-settings-updated-1",
        cursor: "cursor-2",
        eventType: "conversation.settings_updated",
        causationId: command.commandId,
        payload: settings,
      } as const;

      expect(parseAgentCommand(command)).toEqual(command);
      expect(parseAgentCommandV2(command)).toEqual(command);
      expect(() => parseAgentCommandV1(command)).toThrowError(/Agent command v1/);
      expect(parseAgentStreamItem(createdEvent)).toEqual(createdEvent);
      expect(parseAgentStreamItemV2(createdEvent)).toEqual(createdEvent);
      expect(() => parseAgentStreamItemV1(createdEvent)).toThrowError(/Agent stream item v1/);
      expect(parseAgentStreamItem(updatedEvent)).toEqual(updatedEvent);
    },
  );

  it("accepts optional conversation autonomy budgets", () => {
    const settings = {
      thinkingMode: "enabled",
      reasoningEffort: "high",
      modelContinuations: 8,
      toolCalls: 20,
    } as const;
    expect(
      parseAgentCommandV2({
        protocolVersion: 2,
        commandId: "settings-budget-command",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: settings,
      }),
    ).toMatchObject({ payload: settings });
  });

  it("does not treat v2 conversation settings as optional v1 fields", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "settings-command-1",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
    ).toThrowError(/Agent command/);
    expect(() =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: 1,
        eventId: "conversation-created-1",
        cursor: "cursor-1",
        eventType: "conversation.created",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-08-31T08:00:00.000Z",
        causationId: "conversation-create-1",
        correlationId: "conversation-1",
        payload: {
          title: "设备布局",
          settings: { thinkingMode: "enabled", reasoningEffort: "high" },
        },
      }),
    ).toThrowError(/Agent stream item/);
  });

  it("keeps the version-specific stream parsers closed", () => {
    const v1Event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "conversation-created-v1",
      cursor: "cursor-v1",
      eventType: "conversation.created",
      documentRef: "document-1",
      conversationId: "conversation-1",
      occurredAt: "2026-08-31T08:00:00.000Z",
      causationId: "conversation-create-v1",
      correlationId: "conversation-1",
      payload: { title: "v1 会话" },
    } as const;

    expect(parseAgentStreamItemV1(v1Event)).toEqual(v1Event);
    expect(() => parseAgentStreamItemV2(v1Event)).toThrowError(/Agent stream item v2/);
  });

  it.each([
    { thinkingMode: "automatic", reasoningEffort: "high" },
    { thinkingMode: "enabled", reasoningEffort: "medium" },
    { thinkingMode: "enabled", reasoningEffort: "xhigh" },
    { thinkingMode: "enabled" },
    { thinkingMode: "enabled", reasoningEffort: "high", provider: "deepseek" },
  ])("rejects invalid v2 conversation settings payload %#", (payload) => {
    expect(() =>
      parseAgentCommandV2({
        protocolVersion: 2,
        commandId: "settings-command-invalid",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload,
      }),
    ).toThrowError(/Agent command v2/);
  });

  it("requires initial settings on a v2 conversation.created event", () => {
    expect(() =>
      parseAgentStreamItemV2({
        streamItemType: "event",
        protocolVersion: 2,
        eventId: "conversation-created-v2",
        cursor: "cursor-v2",
        eventType: "conversation.created",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-08-31T08:00:00.000Z",
        causationId: "conversation-create-v2",
        correlationId: "conversation-1",
        payload: { title: "v2 会话" },
      }),
    ).toThrowError(/Agent stream item v2/);
  });

  it.each([
    {
      capabilities: {
        protocolVersion: 1,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: { rawReasoning: true },
      },
      mode: "v1-base",
      supportsConversationSettings: false,
    },
    {
      capabilities: {
        protocolVersion: 2,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: {},
      },
      mode: "v2-base",
      supportsConversationSettings: false,
    },
    {
      capabilities: {
        protocolVersion: 2,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: {
          rawReasoning: true,
          thinking: {
            supportedModes: ["enabled", "disabled"],
            supportedEfforts: ["low", "high", "max"],
            defaultMode: "enabled",
            defaultEffort: "high",
          },
        },
      },
      mode: "v2-thinking",
      supportsConversationSettings: true,
    },
  ] as const)("negotiates $mode without changing tool catalog v5", (expected) => {
    expect(negotiateAgentProtocol(expected.capabilities)).toMatchObject({
      mode: expected.mode,
      protocolVersion: expected.capabilities.protocolVersion,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      supportsConversationSettings: expected.supportsConversationSettings,
    });
  });

  it("lets a v1-only client reject v2 and lets upgraded clients reject unknown versions", () => {
    expect(() =>
      negotiateAgentProtocol(
        { protocolVersion: 2, toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION, capabilities: {} },
        [1],
      ),
    ).toThrowError(/does not support Agent protocol v2/);
    expect(() =>
      negotiateAgentProtocol(
        { protocolVersion: 3, toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION, capabilities: {} },
        [1, 2],
      ),
    ).toThrowError(/Agent capabilities/);
  });

  it("accepts a versioned send-message command", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-1",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { content: "把标题改成设备总览" },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(parseAgentCommandV1(command)).toEqual(command);
    expect(() => parseAgentCommandV2(command)).toThrowError(/Agent command v2/);
  });

  it.each([
    {
      commandType: "turn.steer",
      payload: { turnId: "turn-1", content: "改成只移动标题" },
    },
    {
      commandType: "turn.stop",
      payload: { turnId: "turn-1" },
    },
    {
      commandType: "turn.stop_and_start",
      payload: { turnId: "turn-1", content: "创建一个独立的新布局" },
    },
  ])("accepts the $commandType turn control command", ({ commandType, payload }) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    {
      eventType: "steering_message.created",
      payload: { messageId: "message-steer-1", content: "不要改颜色" },
    },
    { eventType: "turn.stop_requested", payload: { status: "stopping" } },
    { eventType: "turn.stopped", payload: { status: "stopped" } },
    { eventType: "turn.waiting", payload: { status: "awaiting_approval" } },
    { eventType: "turn.waiting", payload: { status: "awaiting_clarification" } },
    { eventType: "turn.waiting", payload: { status: "awaiting_write_lease" } },
  ])("accepts the $eventType turn control event", ({ eventType, payload }) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}-${JSON.stringify(payload)}`,
      cursor: "cursor-1",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "turn-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("rejects a turn control command without its target turn", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-stop-1",
        commandType: "turn.stop",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {},
      }),
    ).toThrowError(/Agent command/);
  });

  it.each([
    {
      commandType: "turn.interrupt",
      payload: {
        turnId: "turn-1",
        previousDocumentRevision: 7,
        documentRevision: 8,
        reason: "document_revision_changed",
      },
    },
    {
      commandType: "turn.resume",
      payload: { turnId: "turn-1", documentRevision: 8 },
    },
  ])("accepts the $commandType revision interruption command", ({ commandType, payload }) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it("accepts a durable revision interruption event", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-interrupted",
      cursor: "cursor-interrupted",
      eventType: "turn.interrupted",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-turn.interrupt",
      correlationId: "turn-1",
      payload: {
        status: "interrupted",
        reason: "document_revision_changed",
        previousDocumentRevision: 7,
        documentRevision: 8,
      },
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it.each([
    {
      commandType: "write_lease.acquire",
      payload: { ownerId: "editor-owner-1" },
    },
    {
      commandType: "write_lease.renew",
      payload: { ownerId: "editor-owner-1", fencingToken: 7 },
    },
    {
      commandType: "write_lease.release",
      payload: { ownerId: "editor-owner-1", fencingToken: 7 },
    },
    {
      commandType: "write_lease.takeover",
      payload: { ownerId: "editor-owner-2" },
    },
  ])("accepts the $commandType write execution lease command", ({ commandType, payload }) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    {
      eventType: "write_lease.acquired",
      payload: {
        ownerId: "editor-owner-1",
        fencingToken: 7,
        renewedAt: "2026-07-30T08:00:00.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      },
    },
    {
      eventType: "write_lease.renewed",
      payload: {
        ownerId: "editor-owner-1",
        fencingToken: 7,
        renewedAt: "2026-07-30T08:00:10.000Z",
        expiresAt: "2026-07-30T08:00:40.000Z",
      },
    },
    {
      eventType: "write_lease.lost",
      payload: {
        ownerId: "editor-owner-1",
        fencingToken: 7,
        reason: "taken_over",
        lostAt: "2026-07-30T08:00:12.000Z",
      },
    },
    {
      eventType: "write_lease.lost",
      payload: {
        ownerId: "editor-owner-1",
        fencingToken: 7,
        reason: "document_revision_changed",
        lostAt: "2026-07-30T08:00:12.000Z",
      },
    },
    {
      eventType: "write_lease.released",
      payload: {
        ownerId: "editor-owner-2",
        fencingToken: 8,
        releasedAt: "2026-07-30T08:00:20.000Z",
      },
    },
  ])("accepts the $eventType write execution lease event", ({ eventType, payload }) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}`,
      cursor: "cursor-lease-1",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-lease-1",
      correlationId: "document-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it.each([
    { commandType: "write_lease.acquire", payload: {} },
    {
      commandType: "write_lease.renew",
      payload: { ownerId: "editor-owner-1", fencingToken: 0 },
    },
  ])("rejects an invalid $commandType command", ({ commandType, payload }) => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: `invalid-${commandType}`,
        commandType,
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload,
      }),
    ).toThrowError(/Agent command/);
  });

  it("accepts a command result with the current write execution lease", () => {
    const acceptance = {
      status: "rejected",
      commandId: "command-acquire-2",
      outcome: "rejected",
      reason: "Another editor owns the write execution lease.",
      writeLease: {
        ownerId: "editor-owner-1",
        fencingToken: 7,
        renewedAt: "2026-07-30T08:00:00.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      },
    } as const;

    expect(parseAgentCommandAcceptance(acceptance)).toEqual(acceptance);
  });

  it("accepts a bounded continuation budget for the same turn and execution batch", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-continue-1",
      commandType: "turn.continue",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        batchId: "batch-1",
        budget: { modelContinuations: 50, toolCalls: 200, runtimeMs: 600_000 },
      },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(() =>
      parseAgentCommand({
        ...command,
        payload: {
          ...command.payload,
          budget: { ...command.payload.budget, modelContinuations: 51 },
        },
      }),
    ).toThrowError(/Agent command/);
  });

  it.each([
    {
      toolCallId: "plan-call-1",
      name: "plan.replace",
      arguments: {
        steps: [
          { stepId: "inspect", title: "检查画布", status: "completed" },
          { stepId: "arrange", title: "整理布局", status: "in_progress" },
        ],
      },
    },
    {
      toolCallId: "plan-call-2",
      name: "plan.update_step",
      arguments: { stepId: "arrange", status: "skipped" },
    },
  ] as const)("accepts the $name server orchestration tool", (toolCall) => {
    expect(parseAgentPlanToolCall(toolCall)).toEqual(toolCall);
  });

  it("rejects undeclared plan tool arguments", () => {
    expect(() =>
      parseAgentPlanToolCall({
        toolCallId: "plan-call-invalid",
        name: "plan.update_step",
        arguments: { stepId: "arrange", status: "completed", hidden: true },
      }),
    ).toThrowError(/Agent plan tool call/);
  });

  it.each([
    { toolCallId: "observe-1", name: "workspace.get_summary", arguments: {} },
    {
      toolCallId: "observe-2",
      name: "canvas.get_settings",
      arguments: { fields: ["sizeMode", "fixedSize", "backgroundColor", "grid", "underlay"] },
    },
    {
      toolCallId: "observe-3",
      name: "nodes.find",
      arguments: {
        query: { name: "循环泵", nameMatch: "exact", types: ["device"], selected: false },
        fields: ["id", "name", "type", "bounds", "visible"],
        limit: 20,
      },
    },
    {
      toolCallId: "observe-4",
      name: "nodes.get",
      arguments: {
        targetIds: ["node-1", "node-2"],
        fields: ["id", "name", "type", "visual", "businessData", "connectionPorts"],
        cursor: "2",
        limit: 10,
      },
    },
    {
      toolCallId: "observe-5",
      name: "selection.get",
      arguments: { fields: ["id", "name", "type"], limit: 10 },
    },
    {
      toolCallId: "observe-6",
      name: "materials.list",
      arguments: { category: "设备", fields: ["type", "name", "category"], limit: 25 },
    },
    { toolCallId: "observe-7", name: "history.get_summary", arguments: {} },
    {
      toolCallId: "selection-1",
      name: "selection.set",
      arguments: { targetIds: ["node-1"], expectedRevision: 7 },
    },
    {
      toolCallId: "create-1",
      name: "nodes.create",
      arguments: {
        materialType: "text.multi",
        worldPosition: { x: 160, y: 90 },
        initial: { text: "设备总览" },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "pipe-create-1",
      name: "pipes.create",
      arguments: {
        points: [
          { x: 100, y: 120 },
          { x: 260, y: 120 },
        ],
        name: "冷冻水供水管",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "duplicate-1",
      name: "nodes.duplicate",
      arguments: { targetIds: ["node-1"], expectedRevision: 7, fencingToken: 11 },
    },
    {
      toolCallId: "move-1",
      name: "nodes.move",
      arguments: {
        targetIds: ["node-1", "node-2"],
        delta: { x: 24, y: -12 },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "delete-1",
      name: "nodes.delete",
      arguments: {
        targetIds: ["node-1", "node-2"],
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "transform-1",
      name: "nodes.transform",
      arguments: {
        targetIds: ["node-1"],
        transform: {
          x: 160,
          y: 90,
          width: 120,
          height: 48,
          scaleX: 1.5,
          scaleY: 0.75,
          rotation: 30,
        },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "set-text-1",
      name: "nodes.set_text",
      arguments: {
        targetIds: ["node-1"],
        text: "设备总览",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "set-name-1",
      name: "nodes.set_name",
      arguments: {
        targetIds: ["node-1"],
        name: "主背景",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "set-appearance-1",
      name: "nodes.set_appearance",
      arguments: {
        targetIds: ["node-1", "node-2"],
        appearance: { fill: "#102030", stroke: "#405060", opacity: 0.75 },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "set-visibility-1",
      name: "nodes.set_visibility",
      arguments: {
        targetIds: ["node-1", "node-2"],
        visible: false,
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "canvas-settings-1",
      name: "canvas.update_settings",
      arguments: {
        settings: {
          backgroundColor: "#f4f5f6",
          fixedSize: { width: 1920, height: 1080 },
          grid: {
            enabled: true,
            size: 24,
            color: "#d0d5dd",
            opacity: 0.4,
            strokeWidth: 1,
          },
          snapping: { enabled: true },
        },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "history-undo-1",
      name: "history.undo",
      arguments: {
        target: { kind: "batch", id: "batch-1", commandType: "node.set-text" },
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "history-redo-1",
      name: "history.redo",
      arguments: {
        target: { kind: "entry", id: "history-2", commandType: "node.set-text" },
        expectedRevision: 8,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "reorder-1",
      name: "nodes.reorder",
      arguments: {
        targetIds: ["node-1"],
        kind: "front",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "align-1",
      name: "nodes.align",
      arguments: {
        targetIds: ["node-1", "node-2"],
        kind: "hcenter",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
    {
      toolCallId: "distribute-1",
      name: "nodes.distribute",
      arguments: {
        targetIds: ["node-1", "node-2", "node-3"],
        kind: "hspace",
        expectedRevision: 7,
        fencingToken: 11,
      },
    },
  ] as const satisfies readonly AgentEditorToolCall[])(
    "accepts the $name editor tool",
    (toolCall) => {
      expect(parseAgentEditorToolCall(toolCall)).toEqual(toolCall);
    },
  );

  it("rejects unbounded editor tool queries and undeclared mutation fields", () => {
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "observe-invalid",
        name: "nodes.find",
        arguments: { limit: 51 },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "selection-invalid",
        name: "selection.set",
        arguments: {
          targetIds: ["node-1"],
          expectedRevision: 7,
          arbitraryPatch: [{ path: "/nodes/0/name", value: "changed" }],
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "create-invalid",
        name: "nodes.create",
        arguments: {
          materialType: "device",
          worldPosition: { x: 160, y: 90 },
          expectedRevision: 7,
          fencingToken: 11,
          node: { id: "chosen-by-model", type: "device", visual: { x: 0, y: 0 } },
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "duplicate-invalid",
        name: "nodes.duplicate",
        arguments: { expectedRevision: 7, fencingToken: 11 },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "move-invalid",
        name: "nodes.move",
        arguments: {
          targetIds: ["node-1"],
          delta: { x: 20, y: 10, rotation: 45 },
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "transform-invalid",
        name: "nodes.transform",
        arguments: {
          targetIds: ["node-1"],
          transform: { opacity: 0.5 },
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "appearance-invalid",
        name: "nodes.set_appearance",
        arguments: {
          targetIds: ["node-1"],
          appearance: { rotation: 45 },
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "canvas-invalid",
        name: "canvas.update_settings",
        arguments: {
          settings: { mode: "preview" },
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "undo-bare",
        name: "history.undo",
        arguments: { expectedRevision: 7, fencingToken: 11 },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "reorder-invalid",
        name: "nodes.reorder",
        arguments: {
          targetIds: ["node-1"],
          kind: "middle",
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "align-invalid",
        name: "nodes.align",
        arguments: {
          targetIds: ["node-1"],
          kind: "left",
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "distribute-invalid",
        name: "nodes.distribute",
        arguments: {
          targetIds: ["node-1", "node-2"],
          kind: "hspace",
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it.each([1, 51])("rejects pipes.create with %s path points", (pointCount) => {
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: `pipe-create-${pointCount}`,
        name: "pipes.create",
        arguments: {
          points: Array.from({ length: pointCount }, (_, index) => ({ x: index, y: 20 })),
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it.each([
    "nodes.bind_device",
    "nodes.bind_data",
    "datasets.update",
    "document.import",
    "document.reset",
    "editor.set_mode",
    "ports.create",
    "ports.update",
    "ports.move",
    "ports.delete",
    "canvas.set_underlay",
    "canvas.import_underlay",
    "canvas.replace_underlay",
    "canvas.remove_underlay",
    "canvas.update_underlay",
    "underlay.set",
  ])("keeps %s outside the model editor tool catalog", (name) => {
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: `forbidden-${name}`,
        name,
        arguments: {},
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("exposes no underlay write tools and rejects underlay in canvas.update_settings", () => {
    const allCatalogToolNames = agentEditorToolCallSchema.anyOf.map(
      (schema) => schema.properties.name.const,
    );
    expect([...PERSISTENT_CANVAS_TOOL_NAMES, ...READ_ONLY_EDITOR_TOOL_NAMES]).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/underlay/i)]),
    );
    expect(allCatalogToolNames).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/underlay/i)]),
    );
    expect(
      canvasUpdateSettingsToolCallSchema.properties.arguments.properties.settings.properties,
    ).not.toHaveProperty("underlay");
    expect(() =>
      parseAgentEditorToolCall({
        toolCallId: "canvas-update-underlay-rejected",
        name: "canvas.update_settings",
        arguments: {
          settings: {
            backgroundColor: "#ffffff",
            underlay: { visible: false },
          },
          expectedRevision: 7,
          fencingToken: 11,
        },
      }),
    ).toThrowError(/Agent editor tool call/);
  });

  it("accepts sanitized underlay metadata in workspace.get_summary and canvas.get_settings results without src", () => {
    const summaryWithUnderlay = {
      toolCallId: "summary-with-underlay",
      name: "workspace.get_summary",
      status: "noop",
      summary: "工作区包含 2 个节点，当前选择 0 个，含 PDF 底图（1123×794，第 2 页，可见）。",
      data: {
        documentRevision: 7,
        snapshotRevision: 12,
        nodeCount: 2,
        selectedCount: 0,
        materialCount: 4,
        underlay: {
          kind: "pdf",
          width: 1123,
          height: 794,
          page: 2,
          visible: true,
        },
      },
    } as const;
    const summaryWithoutUnderlay = {
      ...summaryWithUnderlay,
      toolCallId: "summary-without-underlay",
      data: {
        ...summaryWithUnderlay.data,
        underlay: null,
      },
    } as const;
    const settingsWithUnderlay = {
      toolCallId: "settings-with-underlay",
      name: "canvas.get_settings",
      status: "noop",
      summary: "读取 1 个画布设置字段。",
      data: {
        documentRevision: 7,
        settings: {
          underlay: {
            kind: "pdf",
            width: 1123,
            height: 794,
            page: 2,
            visible: false,
          },
        },
      },
    } as const;
    const settingsWithoutUnderlay = {
      ...settingsWithUnderlay,
      toolCallId: "settings-without-underlay",
      data: {
        documentRevision: 7,
        settings: {
          underlay: null,
        },
      },
    } as const;

    expect(parseAgentEditorToolResult(summaryWithUnderlay)).toEqual(summaryWithUnderlay);
    expect(parseAgentEditorToolResult(summaryWithoutUnderlay)).toEqual(summaryWithoutUnderlay);
    expect(parseAgentEditorToolResult(settingsWithUnderlay)).toEqual(settingsWithUnderlay);
    expect(parseAgentEditorToolResult(settingsWithoutUnderlay)).toEqual(settingsWithoutUnderlay);

    expect(() =>
      parseAgentEditorToolResult({
        ...summaryWithUnderlay,
        data: {
          ...summaryWithUnderlay.data,
          underlay: {
            ...summaryWithUnderlay.data.underlay,
            src: "data:application/pdf;base64,JVBERi0xLjQ=",
          },
        },
      }),
    ).toThrowError(/Agent editor tool result/);
    expect(() =>
      parseAgentEditorToolResult({
        ...settingsWithUnderlay,
        data: {
          documentRevision: 7,
          settings: {
            underlay: {
              ...settingsWithUnderlay.data.settings.underlay,
              src: "https://internal.example/floorplan.pdf?token=secret",
            },
          },
        },
      }),
    ).toThrowError(/Agent editor tool result/);

    expect(parseCanvasUnderlaySummary(summaryWithUnderlay.data.underlay)).toEqual(
      summaryWithUnderlay.data.underlay,
    );
    expect(() =>
      parseCanvasUnderlaySummary({
        ...summaryWithUnderlay.data.underlay,
        src: "data:application/pdf;base64,JVBERi0xLjQ=",
      }),
    ).toThrowError(/Canvas underlay summary/);
    expect(
      projectCanvasUnderlaySummary({
        ...summaryWithUnderlay.data.underlay,
        src: "data:application/pdf;base64,JVBERi0xLjQ=",
        fileName: "floorplan.pdf",
      }),
    ).toEqual(summaryWithUnderlay.data.underlay);
    expect(
      projectCanvasUnderlaySummary({
        kind: "pdf",
        width: 0,
        height: 794,
        page: 1,
        visible: true,
      }),
    ).toBeNull();
  });

  it("accepts bounded structured editor tool results", () => {
    const result = {
      toolCallId: "observe-3",
      name: "nodes.find",
      status: "noop",
      summary: "找到 1 个节点。",
      data: {
        documentRevision: 7,
        items: [
          {
            id: "node-1",
            name: "循环泵",
            type: "device",
            bounds: { x: 10, y: 20, width: 80, height: 40 },
            visible: true,
            connectionPorts: [
              {
                nodeId: "node-1",
                portId: "discharge",
                name: "Discharge",
                description: "Primary chilled-water outlet",
                role: "outlet",
                category: "process-piping",
                medium: "water",
                worldPosition: { x: 90, y: 40 },
                worldDirection: { x: 1, y: 0 },
                occupied: true,
                occupiedByConnectionId: "connection-1",
              },
            ],
          },
        ],
        total: 1,
      },
    } as const;

    expect(parseAgentEditorToolResult(result)).toEqual(result);
    expect(() =>
      parseAgentEditorToolResult({
        ...result,
        data: { ...result.data, items: Array.from({ length: 51 }, () => result.data.items[0]) },
      }),
    ).toThrowError(/Agent editor tool result/);
  });

  it("accepts structured editor tool failures", () => {
    expect(
      parseAgentEditorToolResult({
        toolCallId: "tool-failed",
        name: "nodes.find",
        status: "reconciliation_required",
        summary: "节点已变化，需要重新查询。",
        data: {
          documentRevision: 9,
          error: { code: "stale_clarification", message: "Document revision changed." },
        },
      }),
    ).toMatchObject({ status: "reconciliation_required" });
  });

  it("accepts a target clarification result with numbered stable candidates", () => {
    const result = {
      toolCallId: "observe-3",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "找到多个名为循环泵的节点。",
      data: {
        documentRevision: 7,
        candidates: [
          { candidateId: "candidate-1", targetId: "node-1", label: "1. 循环泵" },
          { candidateId: "candidate-2", targetId: "node-2", label: "2. 循环泵" },
        ],
      },
    } as const;

    expect(parseAgentEditorToolResult(result)).toEqual(result);

    const changedResult = {
      toolCallId: "duplicate-1",
      name: "nodes.duplicate",
      status: "changed",
      summary: "已复制 1 个节点。",
      data: {
        previousDocumentRevision: 7,
        documentRevision: 8,
        targetIds: ["node-copy-1"],
        selectionHint: { kind: "replace", targetIds: ["node-copy-1"] },
      },
    } as const;
    expect(parseAgentEditorToolResult(changedResult)).toEqual(changedResult);
  });

  it("carries full structured editor tool parameters and results in durable events", () => {
    const requested = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-tool-requested",
      cursor: "postgres:11",
      eventType: "tool_call.requested",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:02:00.000Z",
      causationId: "model-tool-call-1",
      correlationId: "turn-1",
      payload: {
        summary: "查找名为循环泵的节点。",
        toolCall: {
          toolCallId: "observe-3",
          name: "nodes.find",
          arguments: { query: { name: "循环泵", nameMatch: "exact" }, limit: 20 },
        },
      },
    } as const;
    const clarification = {
      ...requested,
      eventId: "event-tool-clarification",
      cursor: "postgres:12",
      eventType: "tool_call.needs_clarification",
      causationId: "command-tool-result",
      payload: {
        summary: "找到多个名为循环泵的节点。",
        result: {
          toolCallId: "observe-3",
          name: "nodes.find",
          status: "needs_clarification",
          summary: "找到多个名为循环泵的节点。",
          data: {
            documentRevision: 7,
            candidates: [
              { candidateId: "candidate-1", targetId: "node-1", label: "1. 循环泵" },
              { candidateId: "candidate-2", targetId: "node-2", label: "2. 循环泵" },
            ],
          },
        },
      },
    } as const;

    expect(parseAgentStreamItem(requested)).toEqual(requested);
    expect(parseAgentStreamItem(clarification)).toEqual(clarification);
  });

  it("validates exact Action Proposals and their approval lifecycle", () => {
    const proposal = {
      proposalId: "proposal-1",
      toolCallId: "delete-1",
      toolName: "nodes.delete",
      arguments: {
        targetIds: ["node-1", "node-2"],
        expectedRevision: 7,
        fencingToken: 11,
      },
      targetIds: ["node-1", "node-2"],
      impact: {
        affectedObjectCount: 2,
        documentObjectCount: 8,
        documentFraction: 0.25,
        summary: "将删除 2 个对象。",
      },
      documentRevision: 7,
    } as const;
    const commandEnvelope = {
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-1",
    } as const;

    expect(
      parseAgentCommand({
        ...commandEnvelope,
        commandId: "request-approval-1",
        commandType: "tool.request_approval",
        payload: { turnId: "turn-1", proposal },
      }),
    ).toMatchObject({ commandType: "tool.request_approval" });
    expect(
      parseAgentCommand({
        ...commandEnvelope,
        commandId: "approve-1",
        commandType: "tool.resolve_approval",
        payload: {
          turnId: "turn-1",
          proposalId: "proposal-1",
          decision: "approved",
          documentRevision: 7,
        },
      }),
    ).toMatchObject({ commandType: "tool.resolve_approval" });

    const eventEnvelope = {
      streamItemType: "event",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:02:00.000Z",
      causationId: "request-approval-1",
      correlationId: "turn-1",
    } as const;
    expect(
      parseAgentStreamItem({
        ...eventEnvelope,
        eventId: "approval-requested-1",
        cursor: "postgres:20",
        eventType: "tool_call.approval_requested",
        payload: { proposal },
      }),
    ).toMatchObject({ eventType: "tool_call.approval_requested" });
    expect(
      parseAgentStreamItem({
        ...eventEnvelope,
        eventId: "approval-resolved-1",
        cursor: "postgres:21",
        eventType: "tool_call.approval_resolved",
        payload: {
          proposalId: "proposal-1",
          toolCallId: "delete-1",
          decision: "approved",
        },
      }),
    ).toMatchObject({ eventType: "tool_call.approval_resolved" });

    expect(() =>
      parseAgentCommand({
        ...commandEnvelope,
        commandId: "approve-stale",
        commandType: "tool.resolve_approval",
        payload: {
          turnId: "turn-1",
          proposalId: "proposal-1",
          decision: "approved",
        },
      }),
    ).toThrowError(/Agent command/);
  });

  it("accepts editor tool result and clarification commands for the original turn", () => {
    const resultCommand = {
      protocolVersion: 1,
      commandId: "command-tool-result",
      commandType: "tool.result",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        result: {
          toolCallId: "observe-3",
          name: "nodes.find",
          status: "needs_clarification",
          summary: "找到多个名为循环泵的节点。",
          data: {
            documentRevision: 7,
            candidates: [
              { candidateId: "candidate-1", targetId: "node-1", label: "1. 循环泵" },
              { candidateId: "candidate-2", targetId: "node-2", label: "2. 循环泵" },
            ],
          },
        },
      },
    } as const;
    const clarificationCommand = {
      protocolVersion: 1,
      commandId: "command-tool-clarification",
      commandType: "tool.resolve_clarification",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        toolCallId: "observe-3",
        candidateId: "candidate-2",
        documentRevision: 7,
      },
    } as const;

    expect(parseAgentCommand(resultCommand)).toEqual(resultCommand);
    expect(parseAgentCommand(clarificationCommand)).toEqual(clarificationCommand);
  });

  it("accepts a committed canvas write receipt for the original stable tool identity", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-tool-receipt",
      commandType: "tool.receipt",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        receipt: {
          documentRef: "document-1",
          toolCallId: "create-1",
          batchId: "batch-1",
          fencingToken: 11,
          argumentsHash: "a".repeat(64),
          expectedRevision: 7,
          beforeRevision: 7,
          afterRevision: 8,
          result: {
            toolCallId: "create-1",
            name: "nodes.create",
            status: "changed",
            summary: "已创建素材节点。",
            data: {
              documentRevision: 8,
              previousDocumentRevision: 7,
              targetIds: ["node-created"],
            },
          },
          commit: { commitId: "commit-1", revision: 42 },
        },
      },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(() =>
      parseAgentCommand({
        ...command,
        payload: {
          ...command.payload,
          receipt: { ...command.payload.receipt, fencingToken: 0 },
        },
      }),
    ).toThrowError(/Agent command/);
  });

  it.each([
    {
      eventType: "plan.created",
      payload: {
        planId: "turn-1:plan",
        version: 1,
        change: "created",
        steps: [{ stepId: "inspect", title: "检查画布", status: "in_progress" }],
      },
    },
    {
      eventType: "plan.updated",
      payload: {
        planId: "turn-1:plan",
        version: 2,
        previousVersion: 1,
        change: "step_updated",
        steps: [{ stepId: "inspect", title: "检查画布", status: "completed" }],
      },
    },
  ] as const)("accepts the $eventType plan version event", ({ eventType, payload }) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}`,
      cursor: "postgres:8",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "plan-call-1",
      correlationId: "turn-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("requires exhausted budget details when a turn awaits continuation", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-budget-waiting",
      cursor: "postgres:9",
      eventType: "turn.waiting",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: {
        status: "awaiting_continue",
        budget: { exhausted: "tool_calls", used: 60, limit: 60 },
        continueBudget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
        summary: "已完成画布检查和 59 个布局步骤。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() =>
      parseAgentStreamItem({ ...event, payload: { status: "awaiting_continue" } }),
    ).toThrowError(/Agent stream item/);
  });

  it("accepts a durable continuation event with the granted budget", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-continued",
      cursor: "postgres:10",
      eventType: "turn.continued",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:01:00.000Z",
      causationId: "command-continue-1",
      correlationId: "turn-1",
      payload: {
        status: "queued",
        budget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("accepts the durable command and event that create an Agent conversation", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: {},
    } as const;
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-create-1",
      cursor: "1",
      eventType: "conversation.created",
      documentRef: "document-1",
      conversationId: "conversation-default",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-create-1",
      correlationId: "conversation-default",
      payload: { title: "新会话" },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it.each([
    ["conversation.select", {}],
    ["conversation.rename", { title: "冷站布局" }],
    ["conversation.archive", {}],
    ["conversation.restore", {}],
    ["conversation.delete", {}],
  ] as const)("accepts the %s management command", (commandType, payload) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    ["conversation.title_updated", { title: "冷站布局" }],
    ["conversation.selected", {}],
    ["conversation.archived", {}],
    ["conversation.restored", {}],
    ["conversation.deleted", {}],
  ] as const)("accepts the %s projection event", (eventType, payload) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}`,
      cursor: "postgres:2",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "conversation-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("rejects blank manual conversation titles", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-rename-1",
        commandType: "conversation.rename",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { title: "" },
      }),
    ).toThrowError(/Agent command/);
  });

  it("rejects whitespace-only user messages", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-turn-blank",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { content: "   " },
      }),
    ).toThrowError(/Agent command/);
  });

  it("rejects unknown command fields", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-1",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { content: "移动节点", arbitraryPatch: [] },
      }),
    ).toThrowError(/Agent command/);
  });

  it("validates durable command results and keeps subscription cursors opaque", () => {
    expect(
      parseAgentCommandAcceptance({
        status: "duplicate",
        commandId: "command-1",
        outcome: "accepted",
        conversationId: "conversation-default",
        turnId: "turn-1",
        messageId: "message-1",
      }),
    ).toMatchObject({ status: "duplicate", turnId: "turn-1" });
    expect(
      parseAgentEventSubscriptionRequest({
        documentRef: "document-1",
        afterCursor: "postgres:42",
      }),
    ).toEqual({ documentRef: "document-1", afterCursor: "postgres:42" });
  });

  it("accepts a persistent event with a closed payload", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-1",
      cursor: "cursor-1",
      eventType: "content_block.completed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "turn-1",
      payload: {
        blockId: "block-1",
        attemptId: "attempt-1",
        kind: "reasoning",
        text: "先确认标题节点。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("accepts a live content delta without a persistent cursor", () => {
    const delta = {
      streamItemType: "content_delta",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      blockId: "block-1",
      attemptId: "attempt-1",
      kind: "reasoning",
      offset: 4,
      text: "标题。",
    } as const;

    expect(parseAgentStreamItem(delta)).toEqual(delta);
    expect(() => parseAgentStreamItem({ ...delta, offset: -1 })).toThrowError(/Agent stream item/);
    expect(() => parseAgentStreamItem({ ...delta, cursor: "postgres:4" })).toThrowError(
      /Agent stream item/,
    );
  });

  it("accepts an active content snapshot with complete current text", () => {
    const snapshot = {
      streamItemType: "active_content_snapshot",
      protocolVersion: 1,
      documentRef: "document-1",
      blocks: [
        {
          conversationId: "conversation-1",
          turnId: "turn-1",
          blockId: "block-1",
          attemptId: "attempt-1",
          kind: "assistant",
          text: "正在生成回复",
        },
      ],
    } as const;

    expect(parseAgentStreamItem(snapshot)).toEqual(snapshot);
  });

  it("accepts a durable turn started event and requires its turn identity", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-started-1",
      cursor: "cursor-2",
      eventType: "turn.started",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:01.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "running" },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    const { turnId, ...withoutTurnId } = event;
    expect(turnId).toBe("turn-1");
    expect(() => parseAgentStreamItem(withoutTurnId)).toThrowError(/Agent stream item/);
  });

  it("accepts a durable completed turn event with a closed payload", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-completed-1",
      cursor: "cursor-3",
      eventType: "turn.completed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:02.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "completed" },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() =>
      parseAgentStreamItem({ ...event, payload: { status: "completed", hidden: true } }),
    ).toThrowError(/Agent stream item/);
  });

  it("accepts a durable failed turn event with a public error", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-failed-1",
      cursor: "cursor-4",
      eventType: "turn.failed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:02.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: {
        status: "failed",
        error: { code: "model_rejected", message: "模型无法处理该请求。" },
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() => parseAgentStreamItem({ ...event, payload: { status: "failed" } })).toThrowError(
      /Agent stream item/,
    );
  });

  it("accepts a durable reconciliation-required turn event with its pending tool", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-reconciliation-1",
      cursor: "cursor-5",
      eventType: "turn.reconciliation_required",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:03.000Z",
      causationId: "tool-result-command-1",
      correlationId: "turn-1",
      payload: {
        status: "reconciliation_required",
        toolCallId: "tool-write-1",
        summary: "无法证明恢复前的画布写入是否已经提交。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() =>
      parseAgentStreamItem({ ...event, payload: { ...event.payload, retry: true } }),
    ).toThrowError(/Agent stream item/);
  });

  it("rejects a persistent event without correlation metadata", () => {
    expect(() =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: 1,
        eventId: "event-1",
        cursor: "cursor-1",
        eventType: "conversation.created",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-07-30T08:00:00.000Z",
        payload: {},
      }),
    ).toThrowError(/Agent stream item/);
  });

  it("rejects an unknown critical event instead of silently ignoring it", () => {
    expect(() =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: 1,
        eventId: "event-1",
        cursor: "cursor-1",
        eventType: "server.secret_event",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-07-30T08:00:00.000Z",
        payload: {},
      }),
    ).toThrowError(/Agent stream item/);
  });

  it("compiles every discriminated protocol schema branch under strict Ajv and rejects malformed envelopes", () => {
    const strictAjv = new Ajv({ allErrors: true, strict: true });
    addFormats(strictAjv, ["date-time"]);
    const schemasToCompile: readonly object[] = [
      agentCapabilitiesSchema,
      agentCapabilitiesV1Schema,
      agentCommandAcceptanceSchema,
      agentEventSubscriptionRequestSchema,
      contentDeltaSchema,
      activeContentSnapshotSchema,
      canvasUnderlaySummarySchema,
      ...agentCommandSchema.anyOf,
      ...agentEventSchema.anyOf,
      ...agentEditorToolCallSchema.anyOf,
      ...agentEditorToolResultSchema.anyOf,
      ...agentPlanToolCallSchema.anyOf,
    ];
    for (const schema of schemasToCompile) {
      expect(() => strictAjv.compile(schema)).not.toThrow();
    }

    for (const parse of [
      parseAgentCommand,
      parseAgentCommandV1,
      parseAgentCommandV2,
      parseAgentEvent,
      parseAgentEventV1,
      parseAgentEventV2,
      parseAgentStreamItem,
      parseAgentStreamItemV1,
      parseAgentStreamItemV2,
      parseAgentEditorToolCall,
      parseAgentEditorToolResult,
      parseAgentPlanToolCall,
    ]) {
      for (const invalid of [null, "not-an-object", [], {}]) {
        expect(() => parse(invalid)).toThrowError(AgentProtocolValidationError);
      }
    }
  }, 15_000);
});
