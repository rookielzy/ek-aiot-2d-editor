import { describe, expect, it, vi } from "vitest";

import { useEditorAgentSession } from "../app/composables/useEditorAgentSession";
import { EditorMode } from "../types/interaction";
import type { EditorAgentRuntime } from "../types/agent";
import {
  buildDocument,
  buildNode,
  buildProposal,
  createTestEditorStore,
  successResponse,
} from "./agent-test-helpers";

describe("agent proposal apply boundary", () => {
  it("应用 proposal 时先 checkpointHistory 再 applyDocument，且 undo 可恢复", async () => {
    const store = createTestEditorStore();
    const baseline = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Pump" })] });
    const candidate = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Pump A" })] });
    store.applyDocument(baseline);
    store.clearHistory();

    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: candidate })),
      ),
      respondToApproval: vi.fn(async () => successResponse("approval_response")),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => store.exportDocument(),
      getSelectedNodeIds: () => store.selectedNodeIds,
      getMaterials: () => store.materials,
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });
    const checkpoint = vi.spyOn(store, "checkpointHistory");
    const apply = vi.spyOn(store, "applyDocument");

    await session.runProposal("rename node");
    const event = await session.applyProposal(store);

    expect(event).toMatchObject({ proposalId: "proposal-1", status: "applied" });
    expect(checkpoint).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(checkpoint.mock.invocationCallOrder[0]).toBeLessThan(
      apply.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
    expect(store.nodes[0]?.name).toBe("Pump A");

    store.undo();
    expect(store.exportDocument()).toEqual(baseline);
  });

  it("拒绝 stale、缺失 candidate 或只读模式 proposal，且不触发 store mutation", async () => {
    const store = createTestEditorStore();
    const baseline = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Pump" })] });
    const candidate = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Pump A" })] });
    store.applyDocument(baseline);
    store.clearHistory();

    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: candidate })),
      ),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => store.exportDocument(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });
    const apply = vi.spyOn(store, "applyDocument");

    await session.runProposal("rename node");
    store.nodes = [buildNode({ id: "node-1", name: "Changed locally" })];
    const staleEvent = await session.applyProposal(store);
    expect(staleEvent).toBeNull();
    expect(apply).not.toHaveBeenCalled();
    expect(session.error.value?.code).toBe("proposal_stale");

    const missingCandidateRuntime: EditorAgentRuntime = {
      run: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: undefined })),
      ),
    };
    store.applyDocument(baseline);
    apply.mockClear();
    const missingSession = useEditorAgentSession({
      getRuntime: () => missingCandidateRuntime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => baseline,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });
    await missingSession.runProposal("bad");
    expect(await missingSession.applyProposal(store)).toBeNull();
    expect(missingSession.error.value?.code).toBe("proposal_malformed");

    const readonlySession = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.DISPLAY,
      getDocument: () => baseline,
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });
    await readonlySession.runProposal("readonly");
    expect(await readonlySession.applyProposal(store)).toBeNull();
    expect(readonlySession.error.value?.code).toBe("proposal_readonly");
  });

  it("拒绝缺少完整 node visual 的 malformed proposal，避免 applyDocument 崩溃", async () => {
    const store = createTestEditorStore();
    const baseline = buildDocument({ nodes: [buildNode({ id: "node-1", name: "Pump" })] });
    const hostNode = { ...buildNode({ id: "host-1", name: "主机" }) } as Record<string, unknown>;
    delete hostNode.visual;
    const malformedCandidate = {
      ...baseline,
      nodes: [...baseline.nodes, hostNode],
    } as unknown as typeof baseline;
    store.applyDocument(baseline);
    store.clearHistory();

    const runtime: EditorAgentRuntime = {
      run: vi.fn(async () =>
        successResponse("propose", buildProposal({ candidateDocument: malformedCandidate })),
      ),
    };
    const session = useEditorAgentSession({
      getRuntime: () => runtime,
      getMode: () => EditorMode.EDIT,
      getDocument: () => store.exportDocument(),
      getSelectedNodeIds: () => [],
      getMaterials: () => [],
      getRequiredBindingKeys: () => [],
      getRuntimeDatasetVariableNames: () => [],
    });
    const apply = vi.spyOn(store, "applyDocument");

    await session.runProposal("在画布中间放置一台主机");

    expect(session.proposalState.value.reason).toBe("malformed");
    expect(await session.applyProposal(store)).toBeNull();
    expect(apply).not.toHaveBeenCalled();
    expect(session.error.value?.code).toBe("proposal_malformed");
    expect(session.error.value?.message).toContain("nodes[1].visual");
  });
});
