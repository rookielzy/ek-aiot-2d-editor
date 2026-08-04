import { describe, expect, it } from "vitest";

import type { AgentEditorToolCall } from "@ek-aiot/agent-protocol";

import {
  createActionProposal,
  evaluateAgentToolRisk,
  isActionProposalCurrent,
} from "../app/agent/riskPolicy";

function ids(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `node-${index + 1}`);
}

function moveTool(
  targetIds: string[],
  expectedRevision = 7,
): Extract<AgentEditorToolCall, { name: "nodes.move" }> {
  return {
    toolCallId: "move-1",
    name: "nodes.move",
    arguments: {
      targetIds,
      delta: { x: 10, y: 0 },
      expectedRevision,
      fencingToken: 11,
    },
  };
}

describe("Agent Risk Policy", () => {
  it.each([
    [9, 100, "auto"],
    [10, 100, "approval_required"],
    [3, 13, "auto"],
    [3, 12, "approval_required"],
  ] as const)(
    "classifies %i affected objects in a %i-object document as %s",
    (affectedObjectCount, documentObjectCount, decision) => {
      expect(
        evaluateAgentToolRisk(moveTool(ids(affectedObjectCount)), {
          documentObjectCount,
          documentRevision: 7,
        }),
      ).toMatchObject({ decision, affectedObjectCount, documentObjectCount });
    },
  );

  it("counts newly created objects in the affected total", () => {
    const createAssessment = evaluateAgentToolRisk(
      {
        toolCallId: "create-1",
        name: "nodes.create",
        arguments: {
          materialType: "text",
          worldPosition: { x: 10, y: 20 },
          expectedRevision: 7,
          fencingToken: 11,
        },
      },
      { documentObjectCount: 0, documentRevision: 7 },
    );
    const duplicateAssessment = evaluateAgentToolRisk(
      {
        toolCallId: "duplicate-1",
        name: "nodes.duplicate",
        arguments: { targetIds: ids(10), expectedRevision: 7, fencingToken: 11 },
      },
      { documentObjectCount: 40, documentRevision: 7 },
    );
    const pipeAssessment = evaluateAgentToolRisk(
      {
        toolCallId: "pipe-create-1",
        name: "pipes.create",
        arguments: {
          points: [
            { x: 10, y: 20 },
            { x: 80, y: 20 },
          ],
          expectedRevision: 7,
          fencingToken: 11,
        },
      },
      { documentObjectCount: 0, documentRevision: 7 },
    );

    expect(createAssessment).toMatchObject({ decision: "auto", affectedObjectCount: 1 });
    expect(pipeAssessment).toMatchObject({
      decision: "auto",
      baseRisk: "auto",
      affectedObjectCount: 1,
      summary: "将创建 1 个对象。",
    });
    expect(duplicateAssessment).toMatchObject({
      decision: "approval_required",
      affectedObjectCount: 10,
    });
  });

  it("always requires approval for nodes.delete", () => {
    expect(
      evaluateAgentToolRisk(
        {
          toolCallId: "delete-1",
          name: "nodes.delete",
          arguments: { targetIds: ["node-1"], expectedRevision: 7, fencingToken: 11 },
        },
        { documentObjectCount: 100, documentRevision: 7 },
      ),
    ).toMatchObject({ decision: "approval_required", baseRisk: "approval_required" });
  });

  it("rejects a write that was resolved against another document revision", () => {
    expect(
      evaluateAgentToolRisk(moveTool(["node-1"], 6), {
        documentObjectCount: 4,
        documentRevision: 7,
      }),
    ).toMatchObject({ decision: "rejected", reason: "revision_changed" });
  });

  it("rejects writes when the document object count cannot be determined", () => {
    expect(
      evaluateAgentToolRisk(moveTool(["node-1", "node-2"]), {
        documentObjectCount: Number.NaN,
        documentRevision: 7,
      }),
    ).toMatchObject({ decision: "rejected", reason: "invalid_document_object_count" });
    expect(
      evaluateAgentToolRisk(moveTool(["node-1", "node-2", "node-3"]), {
        documentObjectCount: Number.NaN,
        documentRevision: 7,
      }),
    ).toMatchObject({ decision: "rejected", reason: "invalid_document_object_count" });
  });

  it("binds approval to the exact proposal arguments, targets, and revision", () => {
    const toolCall = moveTool(ids(10));
    const context = { documentObjectCount: 20, documentRevision: 7 };
    const proposal = createActionProposal(toolCall, context, "proposal-1");

    expect(proposal).toMatchObject({
      proposalId: "proposal-1",
      toolCallId: "move-1",
      toolName: "nodes.move",
      arguments: toolCall.arguments,
      targetIds: [...ids(10)].sort(),
      documentRevision: 7,
      impact: {
        affectedObjectCount: 10,
        documentObjectCount: 20,
        documentFraction: 0.5,
      },
    });
    expect(isActionProposalCurrent(proposal, toolCall, 7)).toBe(true);
    expect(
      isActionProposalCurrent(
        proposal,
        { ...toolCall, arguments: { ...toolCall.arguments, delta: { x: 20, y: 0 } } },
        7,
      ),
    ).toBe(false);
    expect(isActionProposalCurrent(proposal, moveTool([...ids(9), "another-node"]), 7)).toBe(false);
    expect(isActionProposalCurrent(proposal, toolCall, 8)).toBe(false);
  });
});
