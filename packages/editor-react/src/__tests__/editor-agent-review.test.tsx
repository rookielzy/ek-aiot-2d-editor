import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  EditorMode,
  EditorSchemaVersion,
  MaterialCategory,
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  createDefaultCanvasConfig,
  createStage,
  type AgentRuntimeClient,
  type AgentRuntimeProposeRequest,
  type AgentRuntimeProposeResponse,
  type AgentTimelineEvent,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { EditorControllerProvider } from "../controller/editorControllerContext";
import {
  ApplyDocumentHistoryPolicy,
  createEditorController,
  type EditorController,
  type EditorDocumentChangeMeta,
} from "../controller/editorController";
import { AgentDrawer } from "../components/AgentDrawer";
import { ReactEditorShell } from "../ReactEditorShell";
import { useAgentReview, type AgentReviewController } from "../hooks/useAgentReview";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";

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
    canvas: createDefaultCanvasConfig(),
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

function createMockStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setSelection: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => ({ x: 0, y: 0 })),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    exportPng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
    destroy: vi.fn(),
  };
}

async function render(ui: ReactNode): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(ui);
  });
  return { container, root };
}

async function renderHookHarness(params: {
  controller: EditorController;
  runtime?: AgentRuntimeClient | null;
  agentTarget?: Parameters<typeof useAgentReview>[0]["agentTarget"];
  contextBudgetPolicy?: Parameters<typeof useAgentReview>[0]["contextBudgetPolicy"];
  extraContext?: Parameters<typeof useAgentReview>[0]["extraContext"];
  editable?: boolean;
  locale?: string;
}): Promise<{
  container: HTMLDivElement;
  root: Root;
  review: () => AgentReviewController;
}> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let currentReview: AgentReviewController | null = null;

  function Harness() {
    currentReview = useAgentReview({
      runtime: params.runtime ?? null,
      agentTarget: params.agentTarget,
      contextBudgetPolicy: params.contextBudgetPolicy,
      extraContext: params.extraContext,
      editable: params.editable,
      locale: params.locale,
    });
    return null;
  }

  await act(async () => {
    root.render(
      <EditorControllerProvider controller={params.controller}>
        <Harness />
      </EditorControllerProvider>,
    );
  });

  return {
    container,
    root,
    review: () => {
      if (!currentReview) throw new Error("Agent review harness has not rendered");
      return currentReview;
    },
  };
}

async function renderDrawerHarness(params: {
  controller: EditorController;
  runtime?: AgentRuntimeClient | null;
  agentTarget?: Parameters<typeof useAgentReview>[0]["agentTarget"];
  contextBudgetPolicy?: Parameters<typeof useAgentReview>[0]["contextBudgetPolicy"];
  extraContext?: Parameters<typeof useAgentReview>[0]["extraContext"];
  editable?: boolean;
  onClose?: () => void;
}): Promise<{
  container: HTMLDivElement;
  root: Root;
  review: () => AgentReviewController;
}> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let currentReview: AgentReviewController | null = null;

  function Harness() {
    const review = useAgentReview({
      runtime: params.runtime ?? null,
      agentTarget: params.agentTarget,
      contextBudgetPolicy: params.contextBudgetPolicy,
      extraContext: params.extraContext,
      editable: params.editable,
    });
    currentReview = review;
    return (
      <AgentDrawer
        open
        editable={params.editable ?? true}
        review={review}
        messages={DEFAULT_REACT_EDITOR_MESSAGES}
        onClose={params.onClose ?? (() => {})}
      />
    );
  }

  await act(async () => {
    root.render(
      <EditorControllerProvider controller={params.controller}>
        <Harness />
      </EditorControllerProvider>,
    );
  });

  return {
    container,
    root,
    review: () => {
      if (!currentReview) throw new Error("Agent drawer harness has not rendered");
      return currentReview;
    },
  };
}

async function unmountHarness(root: Root, container: HTMLDivElement): Promise<void> {
  await act(async () => {
    root.unmount();
  });
  container.remove();
}

async function confirmReview(
  getReview: () => AgentReviewController,
): Promise<ReturnType<AgentReviewController["confirm"]>> {
  let result: ReturnType<AgentReviewController["confirm"]> = null;
  await act(async () => {
    result = getReview().confirm();
  });
  return result;
}

function getBodyText(container: HTMLElement): string {
  return container.textContent ?? "";
}

function getBodyTextWithoutFormControls(container: HTMLElement): string {
  const clone = container.cloneNode(true) as HTMLElement;
  for (const element of clone.querySelectorAll("textarea,input,select")) {
    element.remove();
  }
  return clone.textContent ?? "";
}

function findButton(container: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll("button")).find(
    (item) => item.textContent === text,
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Button "${text}" was not found`);
  }
  return button;
}

function setTextareaValue(textarea: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  if (!setter) throw new Error("HTMLTextAreaElement value setter is not available");
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("useAgentReview", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(createStage).mockReturnValue(createMockStageHandle());
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("从 stub runtime 生成 sanitized proposal timeline 和 domain diff，并标记 React source", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([]),
      initialMaterials: [buildMaterial("pump", "水泵")],
    });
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
    const mounted = await renderHookHarness({
      controller,
      runtime,
      locale: "zh-CN",
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      editable: true,
    });

    await act(async () => {
      mounted.review().setPrompt("创建一个水泵");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("proposal_ready");
    expect(mounted.review().timeline[0]?.safeSummary).toBe("Proposal generated");
    expect(mounted.review().proposal?.steps.map((step) => step.kind)).toEqual([
      "create_material_node",
      "set_node_name",
    ]);
    expect(mounted.review().proposal?.domainDiff.createdNodes).toHaveLength(1);
    expect(runtime.propose).toHaveBeenCalledTimes(1);
    expect(runtime.propose.mock.calls[0]?.[0]).toMatchObject({
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      userPrompt: "创建一个水泵",
      promptMetadata: { locale: "zh-CN", source: "react" },
    });

    await unmountHarness(mounted.root, mounted.container);
  });

  it("暴露 safe context warning 和 skipped summary", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([]),
      initialMaterials: [buildMaterial("pump"), buildMaterial("valve")],
    });
    const runtime = createRuntime(buildRuntimeResponse());
    const mounted = await renderHookHarness({
      controller,
      runtime,
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      contextBudgetPolicy: { maxMaterials: 0 },
    });

    await act(async () => {
      mounted.review().setPrompt("检查预算");
      await mounted.review().run();
    });

    expect(
      mounted.review().warnings.some((issue) => issue.code === "context_budget_exceeded"),
    ).toBe(true);
    expect(mounted.review().skipped.length).toBeGreaterThan(0);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("允许 unresolved 与 applicable proposal steps 同时存在", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
        unresolved: [{ code: "needs_device", safeSummary: "需要确认设备编码" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名并提示未解决项");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("proposal_ready");
    expect(mounted.review().proposal?.steps).toHaveLength(1);
    expect(mounted.review().unresolved).toEqual([
      expect.objectContaining({ code: "needs_device", safeSummary: "需要确认设备编码" }),
    ]);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("空 prompt 或空目标不会调用 runtime", async () => {
    const controller = createEditorController();
    const runtime = createRuntime(buildRuntimeResponse());
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      await mounted.review().run();
    });
    expect(runtime.propose).not.toHaveBeenCalled();

    await act(async () => {
      mounted.review().setPrompt("没有选区");
      await mounted.review().run();
    });

    expect(runtime.propose).not.toHaveBeenCalled();
    expect(mounted.review().status).toBe("idle");
    expect(mounted.review().warnings[0]?.code).toBe("empty_target");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("显式空 selection target 不调用 runtime", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    const runtime = createRuntime(buildRuntimeResponse());
    const mounted = await renderHookHarness({
      controller,
      runtime,
      agentTarget: { kind: "selection", nodeIds: [] },
    });

    await act(async () => {
      mounted.review().setPrompt("运行");
      await mounted.review().run();
    });

    expect(runtime.propose).not.toHaveBeenCalled();
    expect(mounted.review().canRun).toBe(false);
    expect(mounted.review().status).toBe("idle");
    expect(mounted.review().warnings[0]?.code).toBe("empty_target");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("忽略较早 run 的迟到结果", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const first = createDeferred<AgentRuntimeProposeResponse>();
    const second = createDeferred<AgentRuntimeProposeResponse>();
    const propose = vi
      .fn<(request: AgentRuntimeProposeRequest) => Promise<AgentRuntimeProposeResponse>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const runtime: AgentRuntimeClient = { propose };
    const mounted = await renderHookHarness({ controller, runtime });

    let firstRun!: Promise<void>;
    let secondRun!: Promise<void>;
    await act(async () => {
      mounted.review().setPrompt("第一次");
      firstRun = mounted.review().run();
      mounted.review().setPrompt("第二次");
      secondRun = mounted.review().run();
      second.resolve(
        buildRuntimeResponse({
          candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第二次" }],
        }) as AgentRuntimeProposeResponse,
      );
      await secondRun;
    });

    await act(async () => {
      first.resolve(
        buildRuntimeResponse({
          candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第一次" }],
        }) as AgentRuntimeProposeResponse,
      );
      await firstRun;
    });

    expect(mounted.review().proposal?.domainDiff.nameChanges[0]?.after).toBe("第二次");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("runtime identity 变化后忽略旧 in-flight 结果", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const first = createDeferred<AgentRuntimeProposeResponse>();
    const firstRuntime: AgentRuntimeClient = { propose: vi.fn(async () => first.promise) };
    const secondRuntime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第二个 runtime" }],
      }),
    );
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let currentReview: AgentReviewController | null = null;

    function Harness({ runtime }: { runtime: AgentRuntimeClient }) {
      currentReview = useAgentReview({ runtime });
      return null;
    }

    const review = () => {
      if (!currentReview) throw new Error("Agent review harness has not rendered");
      return currentReview;
    };

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <Harness runtime={firstRuntime} />
        </EditorControllerProvider>,
      );
    });

    let firstRun!: Promise<void>;
    await act(async () => {
      review().setPrompt("改名");
      firstRun = review().run();
      await Promise.resolve();
    });
    expect(review().status).toBe("running");

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <Harness runtime={secondRuntime} />
        </EditorControllerProvider>,
      );
    });
    expect(review().status).toBe("idle");

    await act(async () => {
      first.resolve(
        buildRuntimeResponse({
          candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "第一个 runtime" }],
        }) as AgentRuntimeProposeResponse,
      );
      await firstRun;
    });

    expect(review().proposal).toBeNull();
    expect(review().status).toBe("idle");
    expect(controller.exportDocument().nodes[0]?.name).toBe("node-1");

    await unmountHarness(root, container);
  });

  it("runtime 版本不兼容时不进入 compiler/apply path", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(buildRuntimeResponse({ agentRuntimeProtocolVersion: 999 }));
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("版本不匹配");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("agent_runtime_incompatible");
    expect(mounted.review().proposal).toBeNull();
    expect(mounted.review().validationIssues[0]?.code).toBe("agent_runtime_incompatible");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("malformed runtime response 进入 provider_error 且不 compile", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime({
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      timeline: "not-array",
      candidateIntents: [],
      unresolved: [],
      errors: [],
    });
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("坏响应");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("provider_error");
    expect(mounted.review().proposal).toBeNull();
    expect(mounted.review().validationIssues[0]?.safeSummary).toContain("malformed");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("agent_not_configured 映射为 not_configured 且不可 apply", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
        errors: [{ code: "agent_not_configured", safeSummary: "Provider key is missing" }],
      }),
    );
    const mounted = await renderHookHarness({
      controller,
      runtime,
      extraContext: [{ kind: "unsupported", nested: { value: "skip" } }],
    });

    await act(async () => {
      mounted.review().setPrompt("运行");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("not_configured");
    expect(mounted.review().proposal?.steps).toHaveLength(1);
    expect(mounted.review().canApply).toBe(false);
    expect(mounted.review().applyDisabledReason).toBe("status");
    expect(
      mounted.review().warnings.some((issue) => issue.code === "unsupported_extra_context"),
    ).toBe(true);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("unsafe visible text 被替换并产生 validation issue", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        timeline: [
          {
            ...buildTimeline("SECRET_PROMPT RAW_PROVIDER_RESPONSE reasoning Bearer token-value"),
            tool: {
              toolName: "SECRET_PROMPT api_key=secret",
              inputSummary: "SECRET_PROMPT authorization: Bearer token-value",
              outputSummary: "SECRET_PROMPT chain-of-thought",
            },
          },
        ],
        candidateIntents: [
          {
            kind: "unresolved_request",
            code: "candidate_unsafe",
            safeSummary: "SECRET_PROMPT api_key=secret",
          },
          {
            kind: "create_material_node",
            materialType: "SECRET_PROMPT api_key=secret",
            position: { x: 120, y: 120 },
          },
        ],
        unresolved: [{ code: "runtime_unsafe", safeSummary: "SECRET_PROMPT api_key=secret" }],
        errors: [{ code: "provider_error", safeSummary: "SECRET_PROMPT sk-secret123" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("SECRET_PROMPT");
      await mounted.review().run();
    });

    const visible = [
      mounted.review().timeline[0]?.safeSummary,
      mounted.review().timeline[0]?.tool?.toolName,
      mounted.review().timeline[0]?.tool?.inputSummary,
      mounted.review().timeline[0]?.tool?.outputSummary,
      mounted.review().unresolved[0]?.safeSummary,
      mounted.review().unresolved[1]?.safeSummary,
      mounted.review().runtimeErrors[0]?.safeSummary,
      mounted
        .review()
        .validationIssues.map((issue) => issue.safeSummary)
        .join(" "),
    ].join(" ");
    expect(visible).not.toContain("SECRET_PROMPT");
    expect(visible).not.toContain("RAW_PROVIDER_RESPONSE");
    expect(visible).not.toContain("api_key");
    expect(
      mounted.review().validationIssues.some((issue) => issue.code === "unsafe_raw_field"),
    ).toBe(true);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("unsafe executable proposal text disables apply and leaves document unchanged", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [
          { kind: "set_node_name", nodeId: "node-1", name: "SECRET_PROMPT api_key=secret" },
        ],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("SECRET_PROMPT");
      await mounted.review().run();
    });

    expect(mounted.review().status).toBe("proposal_ready");
    expect(mounted.review().canApply).toBe(false);
    expect(mounted.review().applyDisabledReason).toBe("unsafe");
    expect(
      mounted.review().validationIssues.some((issue) => issue.path?.startsWith("proposal.steps")),
    ).toBe(true);

    const result = await confirmReview(mounted.review);
    expect(result).toBeNull();
    expect(controller.exportDocument().nodes[0]?.name).toBe("旧名称");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("confirm 使用 core apply 和 React controller CHECKPOINT 一次性提交，并可 undo", async () => {
    const records: Array<{ doc: EditorDocument; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
      onDocumentChange: (doc, meta) => records.push({ doc, meta }),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名");
      await mounted.review().run();
    });
    expect(records).toEqual([]);

    const result = await confirmReview(mounted.review);

    expect(result?.ok).toBe(true);
    expect(mounted.review().status).toBe("applied");
    expect(controller.exportDocument().nodes[0]?.name).toBe("新名称");
    expect(controller.getSnapshot().selectedNodeIds).toEqual([]);
    expect(records).toHaveLength(1);
    expect(records[0]?.meta).toMatchObject({
      kind: "applyDocument",
      source: "host",
      historyPolicy: ApplyDocumentHistoryPolicy.CHECKPOINT,
    });

    controller.actions.undo();
    expect(controller.exportDocument().nodes[0]?.name).toBe("旧名称");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("selection 变化后仍展示并应用 proposal 捕获的原始 target", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-a", "A"), buildNode("node-b", "B")]),
    });
    controller.actions.setSelectedNodeIds(["node-a"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-a", name: "A+" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名");
      await mounted.review().run();
    });
    await act(async () => {
      controller.actions.setSelectedNodeIds(["node-b"]);
    });

    expect(mounted.review().target).toEqual({ kind: "selection", nodeIds: ["node-a"] });
    expect(mounted.review().canApply).toBe(true);

    const result = await confirmReview(mounted.review);

    expect(result?.ok).toBe(true);
    expect(controller.exportDocument().nodes.find((node) => node.id === "node-a")?.name).toBe("A+");
    expect(controller.exportDocument().nodes.find((node) => node.id === "node-b")?.name).toBe("B");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("reject 只标记 review，不写 document", async () => {
    const records: Array<{ doc: EditorDocument; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
      onDocumentChange: (doc, meta) => records.push({ doc, meta }),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名");
      await mounted.review().run();
    });
    await act(async () => {
      mounted.review().reject();
    });

    expect(mounted.review().status).toBe("rejected");
    expect(mounted.review().canApply).toBe(false);
    expect(controller.exportDocument().nodes[0]?.name).toBe("旧名称");
    expect(records).toEqual([]);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("stale proposal confirm 不写 document 或 apply history", async () => {
    const records: Array<{ doc: EditorDocument; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
      onDocumentChange: (doc, meta) => records.push({ doc, meta }),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名");
      await mounted.review().run();
    });
    await act(async () => {
      controller.actions.patchNodesVisual([{ id: "node-1", patch: { x: 180 } }]);
    });
    const recordsBeforeConfirm = records.length;

    const result = await confirmReview(mounted.review);

    expect(result?.ok).toBe(false);
    expect(result && !result.ok ? result.reason : null).toBe("stale");
    expect(mounted.review().status).toBe("stale");
    expect(controller.exportDocument().nodes[0]?.name).toBe("旧名称");
    expect(records).toHaveLength(recordsBeforeConfirm);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("apply_failed proposal confirm 不写 document 或 apply history", async () => {
    const records: Array<{ doc: EditorDocument; meta: EditorDocumentChangeMeta }> = [];
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
      onDocumentChange: (doc, meta) => records.push({ doc, meta }),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
      }),
    );
    const mounted = await renderHookHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("改名");
      await mounted.review().run();
    });
    const step = mounted.review().proposal?.steps[0];
    if (step?.kind !== "set_node_name") throw new Error("Expected set_node_name step");
    step.nodeRef = { kind: "existing", nodeId: "missing-node" };

    const result = await confirmReview(mounted.review);

    expect(result?.ok).toBe(false);
    expect(result && !result.ok ? result.reason : null).toBe("apply_failed");
    expect(mounted.review().status).toBe("apply_failed");
    expect(controller.exportDocument().nodes[0]?.name).toBe("旧名称");
    expect(records).toEqual([]);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("partial_proposal 有 applicable steps 时可 apply，not_configured 不可 apply", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const partialRuntime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "部分建议" }],
        errors: [{ code: "provider_error", safeSummary: "Runtime returned a warning" }],
      }),
    );
    const partial = await renderHookHarness({ controller, runtime: partialRuntime });

    await act(async () => {
      partial.review().setPrompt("部分建议");
      await partial.review().run();
    });
    expect(partial.review().status).toBe("partial_proposal");
    expect(partial.review().canApply).toBe(true);

    await act(async () => {
      partial.review().confirm();
    });
    expect(controller.exportDocument().nodes[0]?.name).toBe("部分建议");
    await unmountHarness(partial.root, partial.container);

    const notConfiguredController = createEditorController({
      initialDocument: buildDocument([buildNode("node-2", "旧名称")]),
    });
    notConfiguredController.actions.setSelectedNodeIds(["node-2"]);
    const notConfigured = await renderHookHarness({
      controller: notConfiguredController,
      runtime: createRuntime(
        buildRuntimeResponse({
          candidateIntents: [{ kind: "set_node_name", nodeId: "node-2", name: "不应应用" }],
          errors: [{ code: "agent_not_configured", safeSummary: "Provider key missing" }],
        }),
      ),
    });

    await act(async () => {
      notConfigured.review().setPrompt("未配置");
      await notConfigured.review().run();
      notConfigured.review().confirm();
    });

    expect(notConfigured.review().status).toBe("not_configured");
    expect(notConfigured.review().canApply).toBe(false);
    expect(notConfiguredController.exportDocument().nodes[0]?.name).toBe("旧名称");

    await unmountHarness(notConfigured.root, notConfigured.container);
  });

  it("AgentDrawer 具备 dialog 语义、打开后聚焦 textarea，并支持 Escape 关闭", async () => {
    const onClose = vi.fn();
    const mounted = await renderDrawerHarness({
      controller: createEditorController(),
      runtime: createRuntime(buildRuntimeResponse()),
      onClose,
    });

    const dialog = mounted.container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(document.activeElement).toBe(mounted.container.querySelector("textarea"));

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("AgentDrawer 展示 timeline、domain diff、unresolved、warnings、skipped 和 runtime errors", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([]),
      initialMaterials: [buildMaterial("pump", "水泵")],
    });
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 120, y: 120 },
            clientRef: "created:pump-1",
          },
          {
            kind: "create_pipe",
            points: [
              { x: 120, y: 120 },
              { x: 220, y: 120 },
            ],
          },
          {
            kind: "set_device_info",
            nodeId: "created:pump-1",
            deviceId: "pump-001",
            deviceName: "1#泵",
          },
        ],
        unresolved: [{ code: "needs_confirm", safeSummary: "需要确认设备编码" }],
        errors: [{ code: "provider_error", safeSummary: "Runtime returned a warning" }],
      }),
    );
    const mounted = await renderDrawerHarness({
      controller,
      runtime,
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      contextBudgetPolicy: { maxExtraContextItems: 0 },
      extraContext: [{ kind: "note", description: "site note" }],
    });

    await act(async () => {
      mounted.review().setPrompt("创建泵站");
      await mounted.review().run();
    });

    const text = getBodyTextWithoutFormControls(mounted.container);
    expect(text).toContain("执行时间线");
    expect(text).toContain("Proposal generated");
    expect(text).toContain("新增图元");
    expect(text).toContain("新增管道");
    expect(text).toContain("设备信息");
    expect(text).toContain("待确认项");
    expect(text).toContain("需要确认设备编码");
    expect(text).toContain("警告");
    expect(text).toContain("跳过上下文");
    expect(text).toContain("运行时错误");
    expect(text).toContain("Runtime returned a warning");
    expect(text).toContain("应用");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("AgentDrawer readonly 和 no-target 状态禁用 run/apply 并显示原因", async () => {
    const mounted = await renderDrawerHarness({
      controller: createEditorController(),
      runtime: createRuntime(buildRuntimeResponse()),
      editable: false,
    });

    const buttons = Array.from(mounted.container.querySelectorAll("button"));
    const run = buttons.find((button) => button.textContent === "运行");
    const apply = buttons.find((button) => button.textContent === "应用");

    expect(run?.disabled).toBe(true);
    expect(apply?.disabled).toBe(true);
    expect(getBodyText(mounted.container)).toContain("请选择目标");
    expect(getBodyText(mounted.container)).toContain("当前模式不能应用变更");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("AgentDrawer not_configured proposal 显示不可 apply 原因", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
        errors: [{ code: "agent_not_configured", safeSummary: "Provider key missing" }],
      }),
    );
    const mounted = await renderDrawerHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("未配置");
      await mounted.review().run();
    });

    expect(findButton(mounted.container, "应用").disabled).toBe(true);
    expect(getBodyTextWithoutFormControls(mounted.container)).toContain("proposal 已处理");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("AgentDrawer DOM 不展示 runtime 或 domain diff 中的 unsafe visible text", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1", "旧名称")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(
      buildRuntimeResponse({
        timeline: [
          buildTimeline("SECRET_PROMPT RAW_PROVIDER_RESPONSE reasoning Bearer token-value"),
        ],
        candidateIntents: [
          {
            kind: "set_node_name",
            nodeId: "node-1",
            name: "SECRET_PROMPT api_key=secret",
          },
        ],
        unresolved: [{ code: "unsafe", safeSummary: "SECRET_PROMPT api_key=secret" }],
        errors: [{ code: "provider_error", safeSummary: "SECRET_PROMPT sk-secret123" }],
      }),
    );
    const mounted = await renderDrawerHarness({ controller, runtime });

    await act(async () => {
      mounted.review().setPrompt("SECRET_PROMPT");
      await mounted.review().run();
    });

    const text = getBodyTextWithoutFormControls(mounted.container);
    expect(text).not.toContain("SECRET_PROMPT");
    expect(text).not.toContain("RAW_PROVIDER_RESPONSE");
    expect(text).not.toContain("api_key");
    expect(text).not.toContain("sk-secret");
    expect(text).toContain("Proposed value hidden for safety.");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("ReactEditorShell 未提供 runtime 或非 edit mode 时不渲染 Agent toolbar 入口", async () => {
    const noRuntime = await render(<ReactEditorShell />);
    expect(
      Array.from(noRuntime.container.querySelectorAll("button")).some(
        (button) => button.textContent === "Agent",
      ),
    ).toBe(false);
    await unmountHarness(noRuntime.root, noRuntime.container);

    const preview = await render(
      <ReactEditorShell
        initialMode={EditorMode.PREVIEW}
        agentRuntime={createRuntime(buildRuntimeResponse())}
      />,
    );
    expect(
      Array.from(preview.container.querySelectorAll("button")).some(
        (button) => button.textContent === "Agent",
      ),
    ).toBe(false);
    await unmountHarness(preview.root, preview.container);
  });

  it("ReactEditorShell edit mode + runtime 显示 Agent button，关闭 drawer 后焦点回到 toolbar button", async () => {
    const mounted = await render(
      <ReactEditorShell agentRuntime={createRuntime(buildRuntimeResponse())} />,
    );
    const agentButton = findButton(mounted.container, "Agent");

    await act(async () => {
      agentButton.click();
    });

    expect(mounted.container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.activeElement).toBe(mounted.container.querySelector("textarea"));

    await act(async () => {
      findButton(mounted.container, "关闭").click();
    });

    expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(agentButton);

    await unmountHarness(mounted.root, mounted.container);
  });

  it("ReactEditorShell runtime 变 null 时关闭 drawer 并 reset review", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([]),
      initialMaterials: [buildMaterial("pump", "水泵")],
    });
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 120, y: 120 },
            clientRef: "created:pump-1",
          },
        ],
      }),
    );
    const target = { kind: "rect" as const, rect: { x: 0, y: 0, width: 500, height: 500 } };
    const mounted = await render(
      <ReactEditorShell controller={controller} agentRuntime={runtime} agentTarget={target} />,
    );

    await act(async () => {
      findButton(mounted.container, "Agent").click();
    });
    const textarea = mounted.container.querySelector("textarea");
    if (!(textarea instanceof HTMLTextAreaElement)) throw new Error("Agent prompt missing");
    await act(async () => {
      setTextareaValue(textarea, "创建泵");
    });
    await act(async () => {
      findButton(mounted.container, "运行").click();
      await Promise.resolve();
    });
    expect(getBodyText(mounted.container)).toContain("Proposal generated");

    await act(async () => {
      mounted.root.render(
        <ReactEditorShell controller={controller} agentRuntime={null} agentTarget={target} />,
      );
    });
    expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      mounted.root.render(
        <ReactEditorShell controller={controller} agentRuntime={runtime} agentTarget={target} />,
      );
    });
    await act(async () => {
      findButton(mounted.container, "Agent").click();
    });

    expect(getBodyText(mounted.container)).not.toContain("Proposal generated");

    await unmountHarness(mounted.root, mounted.container);
  });

  it("ReactEditorShell mode 变为 preview 时保留 drawer 但禁用 run/apply", async () => {
    const controller = createEditorController({
      initialDocument: buildDocument([buildNode("node-1")]),
    });
    controller.actions.setSelectedNodeIds(["node-1"]);
    const runtime = createRuntime(buildRuntimeResponse());
    const mounted = await render(
      <ReactEditorShell controller={controller} mode={EditorMode.EDIT} agentRuntime={runtime} />,
    );

    await act(async () => {
      findButton(mounted.container, "Agent").click();
    });
    expect(mounted.container.querySelector('[role="dialog"]')).not.toBeNull();

    await act(async () => {
      mounted.root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.PREVIEW}
          agentRuntime={runtime}
        />,
      );
    });

    expect(mounted.container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(findButton(mounted.container, "运行").disabled).toBe(true);
    expect(findButton(mounted.container, "应用").disabled).toBe(true);

    await unmountHarness(mounted.root, mounted.container);
  });
});
