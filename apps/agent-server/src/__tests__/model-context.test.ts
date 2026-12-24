import { describe, expect, it } from "vitest";
import type { AgentEditorToolCall, AgentEditorToolResult } from "@ek-aiot/agent-protocol";

import {
  DEFAULT_MODEL_CONTEXT_BUDGET,
  projectModelContext,
  type ModelContextEvent,
  type ModelContextProjection,
  type ModelContextToolCall,
} from "../model-context.js";

function serializedModelPayloadSize(projection: ModelContextProjection): number {
  return JSON.stringify({
    systemConstraints: projection.systemConstraints,
    toolCatalog: projection.toolCatalog,
    rollingSummary: projection.rollingSummary,
    recentMessages: projection.recentMessages,
    relevantFacts: projection.relevantFacts,
    workspaceSummary: projection.workspaceSummary,
    currentIntent: projection.currentIntent,
    activeToolLoop: projection.activeToolLoop,
  }).length;
}

function event(
  cursor: number,
  eventType: ModelContextEvent["eventType"],
  payload: Record<string, unknown>,
  turnId = `turn-${cursor}`,
): ModelContextEvent {
  return { cursor: String(cursor), eventType, payload, turnId };
}

function toolCall(
  overrides: Pick<ModelContextToolCall, "turnId"> &
    Partial<Omit<ModelContextToolCall, "turnId" | "call">> & { call: AgentEditorToolCall },
): ModelContextToolCall {
  return {
    internalToolCallId: overrides.call.toolCallId,
    status: "completed",
    result: null,
    ...overrides,
  };
}

describe("Model Context Projection", () => {
  it("projects bounded conversation facts without replaying old reasoning or large tool results", () => {
    const oldToolResult: AgentEditorToolResult = {
      toolCallId: "old-find",
      name: "nodes.find",
      status: "noop",
      summary: "Found the title node.",
      data: {
        documentRevision: 4,
        items: [{ id: "title", businessData: { detail: "x".repeat(8_000) } }],
        total: 1,
      },
    };
    const projection = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "Move the title node",
      events: [
        event(1, "user_message.created", { content: "Find the title" }),
        event(2, "content_block.completed", {
          kind: "reasoning",
          text: "private old reasoning that must not return",
        }),
        event(3, "content_block.completed", {
          kind: "assistant",
          text: "I found the title node.",
        }),
        event(4, "tool_call.completed", { summary: oldToolResult.summary, result: oldToolResult }),
        event(5, "user_message.created", { content: "Move the title node" }, "turn-current"),
      ],
      toolCalls: [
        toolCall({
          turnId: "turn-1",
          call: { toolCallId: "old-find", name: "nodes.find", arguments: {} },
          result: oldToolResult,
        }),
      ],
      contentBlocks: [],
    });

    expect(projection.currentIntent).toBe("Move the title node");
    expect(projection.systemConstraints).toContain("stable target IDs");
    expect(projection.systemConstraints).toContain("one state-changing editor tool");
    expect(projection.systemConstraints).toContain("valueVisible is false");
    expect(projection.toolCatalog).toContain("workspace.get_summary");
    expect(projection.toolCatalog).toContain("nodes.set_name");
    expect(projection.toolCatalog).toEqual(
      expect.arrayContaining([
        "connections.find",
        "connections.get",
        "connections.create",
        "connections.promote",
        "connections.reconnect",
        "connections.reroute",
        "connections.create_branch",
        "motion.inspect",
        "motion.rules.find",
        "motion.fields.list",
        "motion.templates.list",
        "motion.batch.preview",
        "motion.scenario.preview",
        "motion.audit",
        "motion.rotation.set",
        "motion.style.upsert",
        "motion.preset.apply",
        "motion.rule.delete",
        "motion.preset.save",
        "motion.batch.apply",
        "motion.sequence.apply",
        "motion.scenario.save",
      ]),
    );
    expect(projection.rollingSummary.coveredEventCursor).toBe("2");
    expect(projection.recentMessages).toEqual([
      { role: "assistant", content: "I found the title node.", eventCursor: "3" },
      { role: "user", content: "Move the title node", eventCursor: "5" },
    ]);
    expect(projection.relevantFacts).toEqual([
      {
        toolCallId: "old-find",
        toolName: "nodes.find",
        status: "noop",
        summary: "Found the title node.",
        documentRevision: 4,
      },
    ]);
    expect(JSON.stringify(projection)).not.toContain("private old reasoning");
    expect(JSON.stringify(projection)).not.toContain("businessData");
    expect(projection.audit.usedCharacters).toBeLessThanOrEqual(DEFAULT_MODEL_CONTEXT_BUDGET);
    expect(serializedModelPayloadSize(projection)).toBe(projection.audit.usedCharacters);
  });

  it("keeps a reconciliation-required terminal fact in the rolling summary", () => {
    const projection = projectModelContext(
      {
        currentTurnId: "turn-current",
        currentUserMessage: "继续整理画布",
        events: [
          event(1, "user_message.created", { content: "移动标题" }, "turn-uncertain"),
          event(
            2,
            "turn.reconciliation_required",
            {
              status: "reconciliation_required",
              toolCallId: "move-uncertain",
              summary: "无法证明移动是否已经提交。",
            },
            "turn-uncertain",
          ),
          event(3, "user_message.created", { content: "继续整理画布" }, "turn-current"),
        ],
        toolCalls: [],
        contentBlocks: [],
      },
      { recentMessageLimit: 1 },
    );

    expect(projection.rollingSummary.text).toContain(
      "Turn turn-uncertain: reconciliation_required",
    );
    expect(projection.rollingSummary.coveredEventCursor).toBe("2");
  });

  it("keeps the active tool exchange complete even when its result is large", () => {
    const activeResult: AgentEditorToolResult = {
      toolCallId: "active-get",
      name: "nodes.get",
      status: "noop",
      summary: "Loaded the selected nodes.",
      data: {
        documentRevision: 8,
        items: [{ id: "pump-1", businessData: { detail: "y".repeat(4_000) } }],
        total: 1,
      },
    };
    const projection = projectModelContext(
      {
        currentTurnId: "turn-current",
        currentUserMessage: "Update the selected pump",
        events: [
          event(
            20,
            "user_message.created",
            { content: "Update the selected pump" },
            "turn-current",
          ),
        ],
        toolCalls: [
          toolCall({
            internalToolCallId: "active-get",
            turnId: "turn-current",
            call: {
              toolCallId: "provider-active-get",
              name: "nodes.get",
              arguments: { targetIds: ["pump-1"], fields: ["id", "businessData"] },
            },
            result: activeResult,
          }),
        ],
        contentBlocks: [
          {
            turnId: "turn-current",
            attemptId: "attempt-active",
            kind: "reasoning",
            status: "interrupted",
            text: "I need the selected node details.",
          },
        ],
      },
      { maxCharacters: 1_000 },
    );

    expect(projection.activeToolLoop).toEqual([
      {
        reasoning: "I need the selected node details.",
        assistantToolCalls: [
          {
            toolCallId: "provider-active-get",
            name: "nodes.get",
            arguments: { targetIds: ["pump-1"], fields: ["id", "businessData"] },
          },
        ],
        toolResults: [{ ...activeResult, toolCallId: "provider-active-get" }],
      },
    ]);
    expect(projection.audit.requiredStateExceedsBudget).toBe(true);
    expect(JSON.stringify(projection.activeToolLoop)).toContain("y".repeat(4_000));
  });

  it("removes write-lease fencing tokens from the model tool loop", () => {
    const projection = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "Move the title",
      events: [],
      toolCalls: [
        toolCall({
          turnId: "turn-current",
          call: {
            toolCallId: "provider-move",
            name: "nodes.move",
            arguments: {
              targetIds: ["title"],
              delta: { x: 10, y: 0 },
              expectedRevision: 4,
              fencingToken: 9,
            },
          },
        }),
      ],
      contentBlocks: [],
    });

    expect(projection.activeToolLoop[0]?.assistantToolCalls[0]).toEqual({
      toolCallId: "provider-move",
      name: "nodes.move",
      arguments: {
        targetIds: ["title"],
        delta: { x: 10, y: 0 },
        expectedRevision: 4,
      },
    });
  });

  it("keeps successive model tool attempts as separate assistant exchanges", () => {
    const firstCall = Object.assign(
      toolCall({
        turnId: "turn-current",
        call: { toolCallId: "call-summary", name: "workspace.get_summary", arguments: {} },
        result: {
          toolCallId: "call-summary",
          name: "workspace.get_summary",
          status: "noop",
          summary: "Loaded workspace summary.",
          data: {
            documentRevision: 7,
            snapshotRevision: 7,
            nodeCount: 1,
            selectedCount: 0,
            materialCount: 1,
          },
        },
        sequence: 1,
      }),
      { attemptId: "attempt-summary" },
    );
    const secondCall = Object.assign(
      toolCall({
        turnId: "turn-current",
        call: {
          toolCallId: "call-get",
          name: "nodes.get",
          arguments: { targetIds: ["title"], fields: ["id", "bounds"] },
        },
        result: {
          toolCallId: "call-get",
          name: "nodes.get",
          status: "noop",
          summary: "Loaded title bounds.",
          data: { documentRevision: 7, items: [{ id: "title" }], total: 1 },
        },
        sequence: 2,
      }),
      { attemptId: "attempt-get" },
    );

    const projection = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "Move the title",
      events: [],
      toolCalls: [firstCall, secondCall],
      contentBlocks: [
        {
          turnId: "turn-current",
          attemptId: "attempt-summary",
          kind: "reasoning",
          status: "interrupted",
          text: "First inspect the workspace.",
        },
        {
          turnId: "turn-current",
          attemptId: "attempt-summary",
          kind: "assistant",
          status: "interrupted",
          text: "Checking the workspace.",
        },
        {
          turnId: "turn-current",
          attemptId: "attempt-get",
          kind: "reasoning",
          status: "interrupted",
          text: "Now inspect the title bounds.",
        },
      ],
    });

    expect(projection.activeToolLoop).toEqual([
      {
        reasoning: "First inspect the workspace.",
        assistantContent: "Checking the workspace.",
        assistantToolCalls: [firstCall.call],
        toolResults: [{ ...firstCall.result, toolCallId: "call-summary" }],
      },
      {
        reasoning: "Now inspect the title bounds.",
        assistantToolCalls: [secondCall.call],
        toolResults: [{ ...secondCall.result, toolCallId: "call-get" }],
      },
    ]);
  });

  it("keeps only the bounded Workspace Summary fields and records its document revision", () => {
    const projection = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "What is on the canvas?",
      events: [
        event(10, "user_message.created", { content: "What is on the canvas?" }, "turn-current"),
      ],
      toolCalls: [
        toolCall({
          turnId: "turn-old",
          call: {
            toolCallId: "workspace-old",
            name: "workspace.get_summary",
            arguments: {},
          },
          result: {
            toolCallId: "workspace-old",
            name: "workspace.get_summary",
            status: "noop",
            summary: "old",
            data: {
              documentRevision: 6,
              snapshotRevision: 10,
              nodeCount: 20,
              selectedCount: 0,
              materialCount: 5,
            },
          },
          sequence: 1,
        }),
        toolCall({
          turnId: "turn-recent",
          call: {
            toolCallId: "workspace-latest",
            name: "workspace.get_summary",
            arguments: {},
          },
          result: {
            toolCallId: "workspace-latest",
            name: "workspace.get_summary",
            status: "noop",
            summary: "latest",
            data: {
              documentRevision: 9,
              snapshotRevision: 14,
              nodeCount: 24,
              selectedCount: 2,
              materialCount: 6,
            },
          },
          sequence: 2,
        }),
      ],
      contentBlocks: [],
    });

    expect(projection.workspaceSummary).toEqual({
      sourceToolCallId: "workspace-latest",
      documentRevision: 9,
      snapshotRevision: 14,
      nodeCount: 24,
      selectedCount: 2,
      materialCount: 6,
    });
    expect(projection.audit.workspaceRevision).toBe(9);
    expect(JSON.stringify(projection.workspaceSummary).length).toBeLessThan(300);
  });

  it("projects bounded underlay metadata in workspaceSummary without leaking src", () => {
    const secretSrc = "data:application/pdf;base64,SERVER_CONTEXT_SECRET";
    const projectionWithUnderlay = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "Is there a floorplan underlay?",
      events: [
        event(
          10,
          "user_message.created",
          { content: "Is there a floorplan underlay?" },
          "turn-current",
        ),
      ],
      toolCalls: [
        toolCall({
          turnId: "turn-recent",
          call: {
            toolCallId: "workspace-underlay",
            name: "workspace.get_summary",
            arguments: {},
          },
          result: {
            toolCallId: "workspace-underlay",
            name: "workspace.get_summary",
            status: "noop",
            summary: "summary with underlay",
            data: {
              documentRevision: 11,
              snapshotRevision: 16,
              nodeCount: 8,
              selectedCount: 1,
              materialCount: 5,
              underlay: {
                kind: "pdf",
                width: 1123,
                height: 794,
                page: 2,
                visible: true,
                src: secretSrc,
              } as unknown as {
                kind: "pdf";
                width: number;
                height: number;
                page: number;
                visible: boolean;
              },
            },
          },
          sequence: 1,
        }),
      ],
      contentBlocks: [],
    });

    expect(projectionWithUnderlay.workspaceSummary).toEqual({
      sourceToolCallId: "workspace-underlay",
      documentRevision: 11,
      snapshotRevision: 16,
      nodeCount: 8,
      selectedCount: 1,
      materialCount: 5,
      underlay: {
        kind: "pdf",
        width: 1123,
        height: 794,
        page: 2,
        visible: true,
      },
    });
    expect(JSON.stringify(projectionWithUnderlay.workspaceSummary)).not.toContain("src");
    expect(JSON.stringify(projectionWithUnderlay.workspaceSummary)).not.toContain(secretSrc);
    expect(JSON.stringify(projectionWithUnderlay.workspaceSummary).length).toBeLessThan(300);

    const projectionWithoutUnderlay = projectModelContext({
      currentTurnId: "turn-current",
      currentUserMessage: "Is there a floorplan underlay?",
      events: [
        event(
          10,
          "user_message.created",
          { content: "Is there a floorplan underlay?" },
          "turn-current",
        ),
      ],
      toolCalls: [
        toolCall({
          turnId: "turn-recent",
          call: {
            toolCallId: "workspace-no-underlay",
            name: "workspace.get_summary",
            arguments: {},
          },
          result: {
            toolCallId: "workspace-no-underlay",
            name: "workspace.get_summary",
            status: "noop",
            summary: "summary without underlay",
            data: {
              documentRevision: 12,
              snapshotRevision: 17,
              nodeCount: 8,
              selectedCount: 1,
              materialCount: 5,
              underlay: null,
            },
          },
          sequence: 2,
        }),
      ],
      contentBlocks: [],
    });

    expect(projectionWithoutUnderlay.workspaceSummary).toEqual({
      sourceToolCallId: "workspace-no-underlay",
      documentRevision: 12,
      snapshotRevision: 17,
      nodeCount: 8,
      selectedCount: 1,
      materialCount: 5,
      underlay: null,
    });
  });

  it("trims lower-priority history before recent messages and never omits the current intent", () => {
    const events = Array.from({ length: 12 }, (_, index) =>
      event(index + 1, "user_message.created", {
        content: `Historical request ${index + 1}: ${"detail ".repeat(20)}`,
      }),
    );
    events.push(
      event(13, "content_block.completed", {
        kind: "assistant",
        text: "The most recent answer must stay available.",
      }),
      event(14, "user_message.created", { content: "Current exact intent" }, "turn-current"),
    );

    const projection = projectModelContext(
      {
        currentTurnId: "turn-current",
        currentUserMessage: "Current exact intent",
        events,
        toolCalls: [],
        contentBlocks: [],
      },
      { maxCharacters: 2_400, recentMessageLimit: 2, rollingSummaryMaxCharacters: 300 },
    );

    expect(projection.currentIntent).toBe("Current exact intent");
    expect(projection.recentMessages.at(-1)).toEqual({
      role: "user",
      content: "Current exact intent",
      eventCursor: "14",
    });
    expect(projection.audit.usedCharacters).toBeLessThanOrEqual(2_400);
    expect(projection.audit.trimmedCategories).toContain("rolling_summary");
    expect(projection.rollingSummary.text).toContain("earlier summary facts omitted");
    expect(projection.audit.rollingSummarySourceEventCount).toBe(12);
    expect(projection.audit.rollingSummaryOmittedLineCount).toBeGreaterThan(0);
    expect(serializedModelPayloadSize(projection)).toBe(projection.audit.usedCharacters);
  });
});
