import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentRuntimeClient,
  type AgentRuntimeProposeRequest,
  type AgentRuntimeProposeResponse,
  type AgentTimelineEvent,
} from "@ek-aiot/2d-editor-core";

import { useAgentReview } from "../app/composables/useAgentReview";
import { createEditorStore } from "../stores/editor.store";
import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";
import { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "../types/schema";

function createTestEditorStore() {
  setActivePinia(createPinia());
  const storeId = `agent-review-${crypto.randomUUID()}`;
  return createEditorStore(storeId)();
}

function buildMaterial(type: string, name = type): MaterialItem {
  return {
    type,
    name,
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: {
      width: 80,
      height: 40,
      renderType: "rect",
    },
  };
}

function buildNode(id: string, name = id): NodeInstance {
  return {
    id,
    type: "rect",
    name,
    visual: {
      x: 100,
      y: 100,
      width: 80,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: CanvasSizeMode.FIT,
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    runtimeDatasets: [],
  };
}

function buildTimeline(summary = "Proposal generated"): AgentTimelineEvent {
  return {
    id: "event-1",
    phase: "build_proposal",
    status: "completed",
    safeSummary: summary,
    tool: {
      toolName: "planner",
      inputSummary: "safe input",
      outputSummary: "safe output",
      outputCount: 1,
    },
  };
}

function buildRuntimeResponse(overrides: Record<string, unknown> = {}): unknown {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [buildTimeline()],
    candidateIntents: [],
    unresolved: [],
    errors: [],
    ...overrides,
  };
}

type ProposeMock = ReturnType<
  typeof vi.fn<(request: AgentRuntimeProposeRequest) => Promise<AgentRuntimeProposeResponse>>
>;

function createRuntime(response: unknown): AgentRuntimeClient & {
  propose: ProposeMock;
} {
  const propose = vi.fn(async () => response as AgentRuntimeProposeResponse);
  return { propose };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

describe("useAgentReview", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("从 stub runtime 生成 sanitized proposal timeline 和 domain diff", async () => {
    const store = createTestEditorStore();
    store.materials = [buildMaterial("pump", "水泵")];
    store.applyDocument(buildDocument([]));
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 120, y: 120 },
            clientRef: "created:pump-1",
          },
          { kind: "set_node_name", nodeId: "created:pump-1", name: "1#泵" },
        ],
      }),
    );
    const review = useAgentReview({
      store,
      runtime,
      locale: "zh-CN",
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      editable: true,
    });

    review.prompt.value = "创建一个水泵";
    await review.run();

    expect(review.status.value).toBe("proposal_ready");
    expect(review.timeline.value[0]?.safeSummary).toBe("Proposal generated");
    expect(review.proposal.value?.steps.map((step) => step.kind)).toEqual([
      "create_material_node",
      "set_node_name",
    ]);
    expect(review.proposal.value?.domainDiff.createdNodes).toHaveLength(1);
    expect(runtime.propose).toHaveBeenCalledTimes(1);
    expect(runtime.propose.mock.calls[0]?.[0]).toMatchObject({
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      userPrompt: "创建一个水泵",
      promptMetadata: { locale: "zh-CN", source: "vue" },
    });
  });

  it("暴露 safe context warning 和 skipped summary", async () => {
    const store = createTestEditorStore();
    store.materials = [buildMaterial("pump"), buildMaterial("valve")];
    const runtime = createRuntime(buildRuntimeResponse());
    const review = useAgentReview({
      store,
      runtime,
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      contextBudgetPolicy: { maxMaterials: 0 },
    });

    review.prompt.value = "检查预算";
    await review.run();

    expect(review.warnings.value.some((issue) => issue.code === "context_budget_exceeded")).toBe(
      true,
    );
    expect(review.skipped.value.length).toBeGreaterThan(0);
  });

  it("允许 unresolved 与 applicable proposal steps 同时存在", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1", "旧名称")];
    store.selectedNodeIds = ["node-1"];
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
        unresolved: [{ code: "needs_device", safeSummary: "需要确认设备编码" }],
      }),
    );
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "改名并提示未解决项";
    await review.run();

    expect(review.status.value).toBe("proposal_ready");
    expect(review.proposal.value?.steps).toHaveLength(1);
    expect(review.unresolved.value).toEqual([
      expect.objectContaining({ code: "needs_device", safeSummary: "需要确认设备编码" }),
    ]);
  });

  it("空 prompt 或空目标不会调用 runtime", async () => {
    const store = createTestEditorStore();
    const runtime = createRuntime(buildRuntimeResponse());
    const review = useAgentReview({ store, runtime });

    await review.run();
    expect(runtime.propose).not.toHaveBeenCalled();

    review.prompt.value = "没有选区";
    await review.run();

    expect(runtime.propose).not.toHaveBeenCalled();
    expect(review.status.value).toBe("idle");
    expect(review.warnings.value[0]?.code).toBe("empty_target");
  });

  it("忽略较早 run 的迟到结果", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1", "旧名称")];
    store.selectedNodeIds = ["node-1"];
    const first = createDeferred<AgentRuntimeProposeResponse>();
    const second = createDeferred<AgentRuntimeProposeResponse>();
    const propose = vi
      .fn<(request: AgentRuntimeProposeRequest) => Promise<AgentRuntimeProposeResponse>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const runtime: AgentRuntimeClient = { propose };
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "第一次";
    const firstRun = review.run();
    review.prompt.value = "第二次";
    const secondRun = review.run();
    second.resolve(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第二次" }],
      }) as AgentRuntimeProposeResponse,
    );
    await secondRun;
    first.resolve(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第一次" }],
      }) as AgentRuntimeProposeResponse,
    );
    await firstRun;

    expect(review.proposal.value?.domainDiff.nameChanges[0]?.after).toBe("第二次");
  });

  it("runtime 版本不兼容时不进入 compiler/apply path", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const runtime = createRuntime(
      buildRuntimeResponse({
        agentRuntimeProtocolVersion: 999,
      }),
    );
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "版本不匹配";
    await review.run();

    expect(review.status.value).toBe("agent_runtime_incompatible");
    expect(review.proposal.value).toBeNull();
    expect(review.validationIssues.value[0]?.code).toBe("agent_runtime_incompatible");
  });

  it("malformed runtime response 进入 provider_error 且不 compile", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const runtime = createRuntime({
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      timeline: "not-array",
      candidateIntents: [],
      unresolved: [],
      errors: [],
    });
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "坏响应";
    await review.run();

    expect(review.status.value).toBe("provider_error");
    expect(review.proposal.value).toBeNull();
    expect(review.validationIssues.value[0]?.safeSummary).toContain("malformed");
  });

  it("agent_not_configured 映射为 not_configured", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const runtime = createRuntime(
      buildRuntimeResponse({
        errors: [{ code: "agent_not_configured", safeSummary: "Provider key is missing" }],
      }),
    );
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "运行";
    await review.run();

    expect(review.status.value).toBe("not_configured");
    expect(review.runtimeErrors.value[0]?.safeSummary).toBe("Provider key is missing");
  });

  it("runtime throw 和 unsafe visible text 不泄漏 raw prompt/provider/reasoning", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const throwingRuntime: AgentRuntimeClient = {
      propose: vi.fn(async () => {
        throw new Error("RAW_PROVIDER_RESPONSE sk-secret-token");
      }),
    };
    const throwingReview = useAgentReview({ store, runtime: throwingRuntime });

    throwingReview.prompt.value = "SECRET_PROMPT";
    await throwingReview.run();

    expect(throwingReview.status.value).toBe("provider_error");
    expect(throwingReview.runtimeErrors.value[0]?.safeSummary).not.toContain(
      "RAW_PROVIDER_RESPONSE",
    );
    expect(throwingReview.runtimeErrors.value[0]?.safeSummary).not.toContain("sk-secret-token");

    const unsafeRuntime = createRuntime(
      buildRuntimeResponse({
        timeline: [buildTimeline("SECRET_PROMPT RAW_PROVIDER_RESPONSE reasoning")],
        rawProviderResponse: "provider raw payload",
      }),
    );
    const unsafeReview = useAgentReview({ store, runtime: unsafeRuntime });

    unsafeReview.prompt.value = "SECRET_PROMPT";
    await unsafeReview.run();

    expect(unsafeReview.timeline.value[0]?.safeSummary).not.toContain("SECRET_PROMPT");
    expect(unsafeReview.timeline.value[0]?.safeSummary).not.toContain("RAW_PROVIDER_RESPONSE");
    expect(unsafeReview.timeline.value[0]?.safeSummary).not.toContain("reasoning");
    expect(unsafeReview.validationIssues.value.some((issue) => issue.code === "unsafe_raw_field"))
      .toBe(true);
  });

  it("confirm apply_failed 保持 document/history 不变", async () => {
    const store = createTestEditorStore();
    store.materials = [buildMaterial("pump")];
    store.applyDocument(buildDocument([]));
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 120, y: 120 },
          },
        ],
      }),
    );
    const review = useAgentReview({
      store,
      runtime,
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    });

    review.prompt.value = "创建泵";
    await review.run();
    const proposal = review.proposal.value;
    expect(proposal).not.toBeNull();
    if (!proposal) return;
    review.proposal.value = {
      ...proposal,
      steps: proposal.steps.map((step) =>
        step.kind === "create_material_node" ? { ...step, materialType: "missing" } : step,
      ),
    };

    const result = review.confirm();

    expect(result?.ok).toBe(false);
    expect(review.status.value).toBe("apply_failed");
    expect(store.nodes).toEqual([]);
    expect(store.history.past.length).toBe(0);
  });
});
