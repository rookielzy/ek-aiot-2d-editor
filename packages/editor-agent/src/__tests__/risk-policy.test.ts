import { describe, expect, it } from "vitest";

import type { AgentEditorToolCall } from "@ek-aiot/agent-protocol";

import { createActionProposal, evaluateAgentToolRisk, isActionProposalCurrent } from "../index";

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
  it("counts topology endpoint, connection, route, and fitting effects", () => {
    const create = {
      toolCallId: "create-connection",
      name: "connections.create",
      arguments: {
        source: { nodeId: "pump", portId: "out" },
        target: { nodeId: "tank", portId: "in" },
        expectedRevision: 7,
        fencingToken: 11,
      },
    } as const satisfies AgentEditorToolCall;
    const branch = {
      toolCallId: "create-branch",
      name: "connections.create_branch",
      arguments: {
        fittingMaterialType: "fitting.tee",
        worldPosition: { x: 200, y: 120 },
        connections: [
          {
            source: { kind: "external", nodeId: "pump", portId: "out" },
            target: { kind: "fitting", portId: "in" },
          },
          {
            source: { kind: "fitting", portId: "out-a" },
            target: { kind: "external", nodeId: "tank-a", portId: "in" },
          },
          {
            source: { kind: "fitting", portId: "out-b" },
            target: { kind: "external", nodeId: "tank-b", portId: "in" },
          },
        ],
        expectedRevision: 7,
        fencingToken: 11,
      },
    } as const satisfies AgentEditorToolCall;

    expect(
      evaluateAgentToolRisk(create, { documentObjectCount: 20, documentRevision: 7 }),
    ).toMatchObject({ affectedObjectCount: 4, targetIds: ["pump", "tank"], decision: "auto" });
    expect(
      evaluateAgentToolRisk(branch, { documentObjectCount: 20, documentRevision: 7 }),
    ).toMatchObject({
      affectedObjectCount: 10,
      targetIds: ["pump", "tank-a", "tank-b"],
      decision: "approval_required",
    });
  });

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

  it("enforces both independent confirmation thresholds for motion.batch.apply and rejects target/argument tampering", () => {
    const batchApply = (
      targetIds: string[],
      extra?: Partial<Extract<AgentEditorToolCall, { name: "motion.batch.apply" }>["arguments"]>,
    ): Extract<AgentEditorToolCall, { name: "motion.batch.apply" }> => ({
      toolCallId: "batch-1",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId: "preset-pump" },
        targetIds,
        mode: "adapt",
        merge: "append",
        expectedRevision: 7,
        fencingToken: 11,
        ...extra,
      },
    });

    // Threshold 1: >= 10 objects (even when < 25% of document)
    expect(
      evaluateAgentToolRisk(batchApply(ids(9)), { documentObjectCount: 100, documentRevision: 7 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 9 });
    expect(
      evaluateAgentToolRisk(batchApply(ids(10)), { documentObjectCount: 100, documentRevision: 7 }),
    ).toMatchObject({ decision: "approval_required", affectedObjectCount: 10 });

    // Threshold 2: >= 3 objects AND >= 25% of document
    expect(
      evaluateAgentToolRisk(batchApply(ids(3)), { documentObjectCount: 12, documentRevision: 7 }),
    ).toMatchObject({
      decision: "approval_required",
      affectedObjectCount: 3,
      documentFraction: 0.25,
    });
    expect(
      evaluateAgentToolRisk(batchApply(ids(3)), { documentObjectCount: 13, documentRevision: 7 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 3 });
    expect(
      evaluateAgentToolRisk(batchApply(ids(2)), { documentObjectCount: 4, documentRevision: 7 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 2, documentFraction: 0.5 });

    // Single preset creation is auto-approved and affects 1 object
    expect(
      evaluateAgentToolRisk(
        {
          toolCallId: "save-preset-1",
          name: "motion.preset.save",
          arguments: {
            sourceNodeId: "pump-src",
            name: "水泵预设",
            kind: "preset",
            expectedRevision: 7,
            fencingToken: 11,
          },
        },
        { documentObjectCount: 4, documentRevision: 7 },
      ),
    ).toMatchObject({
      decision: "auto",
      affectedObjectCount: 1,
      targetIds: ["pump-src"],
    });

    // Action proposal invalidates on target change, mode/merge change, or revision change
    const call = batchApply(ids(10));
    const proposal = createActionProposal(
      call,
      { documentObjectCount: 100, documentRevision: 7 },
      "proposal-batch-1",
    );
    expect(isActionProposalCurrent(proposal, call, 7)).toBe(true);
    expect(isActionProposalCurrent(proposal, batchApply([...ids(9), "node-11"]), 7)).toBe(false);
    expect(isActionProposalCurrent(proposal, batchApply(ids(10), { merge: "overwrite" }), 7)).toBe(
      false,
    );
    expect(isActionProposalCurrent(proposal, call, 8)).toBe(false);
  });

  it("enforces confirmation thresholds, clearTargetIds, and overwriteExisting escalations for Catalog v8 scenario tools", () => {
    const step = (targetId: string) => ({
      targetId,
      duration: 500,
      inputs: [
        {
          connectionId: "station",
          deviceId: "pump",
          propertyId: "t",
          kind: "number" as const,
          value: 1,
        },
      ],
    });
    const seqCall = (
      targetIds: string[],
      clearTargetIds?: string[],
    ): Extract<AgentEditorToolCall, { name: "motion.sequence.apply" }> => ({
      toolCallId: "seq-1",
      name: "motion.sequence.apply",
      arguments: {
        steps: targetIds.map(step),
        ...(clearTargetIds ? { clearTargetIds } : {}),
        expectedRevision: 3,
        fencingToken: 5,
      },
    });

    // >= 10 objects triggers approval
    expect(
      evaluateAgentToolRisk(seqCall(ids(9)), { documentObjectCount: 100, documentRevision: 3 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 9 });
    expect(
      evaluateAgentToolRisk(seqCall(ids(10)), { documentObjectCount: 100, documentRevision: 3 }),
    ).toMatchObject({ decision: "approval_required", affectedObjectCount: 10 });

    // >= 3 and >= 25% triggers approval
    expect(
      evaluateAgentToolRisk(seqCall(ids(3)), { documentObjectCount: 12, documentRevision: 3 }),
    ).toMatchObject({
      decision: "approval_required",
      affectedObjectCount: 3,
      documentFraction: 0.25,
    });
    expect(
      evaluateAgentToolRisk(seqCall(ids(3)), { documentObjectCount: 13, documentRevision: 3 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 3 });

    // clearTargetIds always escalates even for a single node
    expect(
      evaluateAgentToolRisk(seqCall(["node-1"], ["node-2"]), {
        documentObjectCount: 50,
        documentRevision: 3,
      }),
    ).toMatchObject({ decision: "approval_required", affectedObjectCount: 2 });

    // scenario.save auto for new scenario, approval_required for overwriteExisting: true
    const scnCall = (
      overwriteExisting?: boolean,
    ): Extract<AgentEditorToolCall, { name: "motion.scenario.save" }> => ({
      toolCallId: "scn-1",
      name: "motion.scenario.save",
      arguments: {
        name: "故障恢复",
        frames: [
          {
            at: 0,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "t",
                kind: "number",
                value: 1,
              },
            ],
          },
        ],
        ...(overwriteExisting === undefined ? {} : { overwriteExisting }),
        expectedRevision: 3,
        fencingToken: 5,
      },
    });
    expect(
      evaluateAgentToolRisk(scnCall(false), { documentObjectCount: 2, documentRevision: 3 }),
    ).toMatchObject({ decision: "auto", affectedObjectCount: 1 });
    expect(
      evaluateAgentToolRisk(scnCall(true), { documentObjectCount: 50, documentRevision: 3 }),
    ).toMatchObject({ decision: "approval_required", affectedObjectCount: 1 });

    // Proposal invalidates on target/argument/revision tampering
    const proposal = createActionProposal(
      seqCall(ids(3)),
      { documentObjectCount: 12, documentRevision: 3 },
      "prop-seq-1",
    );
    expect(isActionProposalCurrent(proposal, seqCall(ids(3)), 3)).toBe(true);
    expect(isActionProposalCurrent(proposal, seqCall(["node-1", "node-2", "node-4"]), 3)).toBe(
      false,
    );
    expect(isActionProposalCurrent(proposal, seqCall(ids(3), ["node-9"]), 3)).toBe(false);
    expect(isActionProposalCurrent(proposal, seqCall(ids(3)), 4)).toBe(false);
  });
});
