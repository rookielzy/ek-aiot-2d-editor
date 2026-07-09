import { createApp, defineComponent, h, nextTick, ref } from "vue";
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

vi.mock("../canvas/CanvasHost.vue", () => ({
  default: {
    name: "CanvasHost",
    template: '<div data-testid="canvas-host"></div>',
  },
}));

import EditorShell from "../app/EditorShell.vue";
import AgentDrawer from "../app/components/AgentDrawer.vue";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { useAgentReview } from "../app/composables/useAgentReview";
import type { AgentReviewController } from "../app/composables/useAgentReview";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore } from "../stores/editor.store";
import { EditorMode } from "../types/interaction";
import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";
import { CanvasSizeMode, EditorSchemaVersion, MaterialCategory } from "../types/schema";
import { EditorLocale, EditorThemeMode } from "../types/ui";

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

  it("agent_not_configured 优先级高于 context warning", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const runtime = createRuntime(
      buildRuntimeResponse({
        candidateIntents: [{ kind: "set_node_name", nodeId: "node-1", name: "新名称" }],
        errors: [{ code: "agent_not_configured", safeSummary: "Provider key is missing" }],
      }),
    );
    const review = useAgentReview({
      store,
      runtime,
      extraContext: [{ kind: "unsupported", nested: { value: "skip" } }],
    });

    review.prompt.value = "运行";
    await review.run();

    expect(review.status.value).toBe("not_configured");
    expect(review.proposal.value?.steps).toHaveLength(1);
    expect(review.canApply.value).toBe(false);
    expect(review.warnings.value.some((issue) => issue.code === "unsupported_extra_context")).toBe(
      true,
    );
  });

  it("runtime typed throw 的 agent_not_configured 映射为 not_configured 且仍脱敏", async () => {
    const store = createTestEditorStore();
    store.nodes = [buildNode("node-1")];
    store.selectedNodeIds = ["node-1"];
    const runtime: AgentRuntimeClient = {
      propose: vi.fn(async () => {
        throw {
          code: "agent_not_configured",
          safeSummary: "SECRET_PROMPT api_key=secret",
        };
      }),
    };
    const review = useAgentReview({ store, runtime });

    review.prompt.value = "SECRET_PROMPT";
    await review.run();

    expect(review.status.value).toBe("not_configured");
    expect(review.runtimeErrors.value[0]?.code).toBe("agent_not_configured");
    expect(review.runtimeErrors.value[0]?.safeSummary).not.toContain("SECRET_PROMPT");
    expect(review.runtimeErrors.value[0]?.safeSummary).not.toContain("api_key");
    expect(review.validationIssues.value.some((issue) => issue.code === "unsafe_raw_field")).toBe(
      true,
    );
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
    expect(
      unsafeReview.validationIssues.value.some((issue) => issue.code === "unsafe_raw_field"),
    ).toBe(true);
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

function findButton(label: string): HTMLButtonElement {
  const buttons = [...document.body.querySelectorAll("button")];
  const button = buttons.find((item) => item.textContent?.trim() === label);
  expect(button).toBeDefined();
  return button as HTMLButtonElement;
}

function queryButton(label: string): HTMLButtonElement | null {
  const buttons = [...document.body.querySelectorAll("button")];
  return (buttons.find((item) => item.textContent?.trim() === label) as HTMLButtonElement) ?? null;
}

async function flushAgentUi(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
  await nextTick();
}

async function mountAgentDrawer(params: {
  review: AgentReviewController;
  editable?: boolean;
  open?: boolean;
  onClose?: () => void;
}): Promise<{ unmount: () => void; onClose: ReturnType<typeof vi.fn> }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const onClose = vi.fn(params.onClose);
  const messages = resolveEditorMessages(EditorLocale.EN_US, {});
  const themeTokens = resolveEditorUiThemeTokens("light");
  const app = createApp(
    defineComponent({
      setup() {
        provideEditorUiRuntime({
          themeMode: EditorThemeMode.LIGHT,
          resolvedTheme: "light",
          locale: EditorLocale.EN_US,
          messages,
          themeTokens,
          cssVars: toEditorCssVars(themeTokens),
        });
        return () =>
          h(AgentDrawer, {
            open: params.open ?? true,
            editable: params.editable ?? true,
            review: params.review,
            onClose,
          });
      },
    }),
  );

  app.mount(container);
  await nextTick();
  await nextTick();
  return {
    unmount: () => app.unmount(),
    onClose,
  };
}

async function createDrawerReadyReview(
  params: {
    unresolved?: boolean;
    unsafe?: boolean;
  } = {},
): Promise<AgentReviewController> {
  const store = createTestEditorStore();
  store.materials = [buildMaterial("pump", "Pump")];
  store.applyDocument(buildDocument([buildNode("tank-1", "Tank")]));
  const responseOverrides: Record<string, unknown> = {
    timeline: [
      buildTimeline(
        params.unsafe ? "SECRET_PROMPT RAW_PROVIDER_RESPONSE reasoning" : "Proposal generated",
      ),
    ],
    candidateIntents: [
      {
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 220, y: 120 },
        clientRef: "created:pump-1",
      },
      {
        kind: "set_device_info",
        nodeId: "created:pump-1",
        deviceId: "pump-001",
        deviceName: "Pump 001",
      },
      {
        kind: "create_pipe",
        points: [
          { x: 140, y: 120 },
          { x: 220, y: 120 },
        ],
        endpointNodeIds: { from: "tank-1", to: "created:pump-1" },
      },
    ],
    unresolved: params.unresolved
      ? [{ code: "needs_operator", safeSummary: "Operator must confirm the area" }]
      : [],
  };
  if (params.unsafe) responseOverrides.rawProviderResponse = "provider raw payload";
  const runtime = createRuntime(buildRuntimeResponse(responseOverrides));
  const review = useAgentReview({
    store,
    runtime,
    agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
    contextBudgetPolicy: { maxExtraContextItems: params.unresolved ? 0 : 20 },
    extraContext: params.unresolved
      ? [{ kind: "note", label: "Area note", description: "Context that can be skipped" }]
      : [],
  });

  review.prompt.value = params.unsafe ? "SECRET_PROMPT" : "Create pump station";
  await review.run();
  return review;
}

describe("AgentDrawer", () => {
  it("渲染 proposal timeline、domain diff、unresolved 和 warnings 分区", async () => {
    const review = await createDrawerReadyReview({ unresolved: true });
    const mounted = await mountAgentDrawer({ review });
    const bodyText = document.body.textContent ?? "";

    expect(document.body.querySelector('[role="dialog"]')?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement?.tagName).toBe("TEXTAREA");
    expect(bodyText).toContain("Proposal generated");
    expect(bodyText).toContain("Created nodes");
    expect(bodyText).toContain("Created pipes");
    expect(bodyText).toContain("Device info");
    expect(bodyText).toContain("Operator must confirm the area");
    expect(bodyText).toContain("Skipped context");

    mounted.unmount();
  });

  it("空 target 禁用 run，readonly 禁用 apply", async () => {
    const store = createTestEditorStore();
    const review = useAgentReview({ store, runtime: createRuntime(buildRuntimeResponse()) });
    review.prompt.value = "No target";
    const noTarget = await mountAgentDrawer({ review });

    expect(findButton("Run").disabled).toBe(true);
    expect(document.body.textContent).toContain("Select a target");
    noTarget.unmount();

    const ready = await createDrawerReadyReview();
    const readonly = await mountAgentDrawer({ review: ready, editable: false });

    expect(findButton("Apply").disabled).toBe(true);
    expect(document.body.textContent).toContain("Current mode cannot apply changes");
    readonly.unmount();
  });

  it("覆盖关键状态文案并通过 Escape 关闭", async () => {
    const review = await createDrawerReadyReview();
    const statuses: Array<[AgentReviewController["status"]["value"], string]> = [
      ["not_configured", "Runtime not configured"],
      ["agent_runtime_incompatible", "Runtime incompatible"],
      ["provider_error", "Provider error"],
      ["apply_failed", "Apply failed"],
      ["stale", "Canvas changed"],
      ["applied", "Applied"],
      ["rejected", "Rejected"],
    ];

    for (const [status, label] of statuses) {
      review.status.value = status;
      const mounted = await mountAgentDrawer({ review });
      expect(document.body.textContent).toContain(label);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      expect(mounted.onClose).toHaveBeenCalledTimes(1);
      mounted.unmount();
    }
  });

  it("reject/apply buttons call the review controller", async () => {
    const review = await createDrawerReadyReview();
    const reject = vi.spyOn(review, "reject");
    const confirm = vi.spyOn(review, "confirm");
    const mounted = await mountAgentDrawer({ review });

    findButton("Reject").click();
    expect(reject).toHaveBeenCalledTimes(1);
    review.status.value = "proposal_ready";
    findButton("Apply").click();
    expect(confirm).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });

  it("drawer DOM 不展示 raw prompt/provider response/reasoning", async () => {
    const review = await createDrawerReadyReview({ unsafe: true });
    const mounted = await mountAgentDrawer({ review });
    const bodyText = document.body.textContent ?? "";

    expect(bodyText).not.toContain("SECRET_PROMPT");
    expect(bodyText).not.toContain("RAW_PROVIDER_RESPONSE");
    expect(bodyText).not.toContain("reasoning");
    expect(bodyText).not.toContain("provider raw payload");

    mounted.unmount();
  });
});

async function mountEditorShell(params: {
  storeId: string;
  runtime?: AgentRuntimeClient | null;
  mode?: (typeof EditorMode)[keyof typeof EditorMode];
  agentTarget?: Parameters<typeof useAgentReview>[0]["agentTarget"];
  materials?: MaterialItem[];
}): Promise<{ unmount: () => void }> {
  const pinia = createPinia();
  setActivePinia(pinia);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const app = createApp(EditorShell, {
    storeId: params.storeId,
    locale: EditorLocale.EN_US,
    mode: params.mode ?? EditorMode.EDIT,
    agentRuntime: params.runtime ?? null,
    agentTarget: params.agentTarget ?? null,
    materials: params.materials ?? [],
  });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  await nextTick();
  return { unmount: () => app.unmount() };
}

describe("EditorShell Agent wiring", () => {
  it("未提供 runtime 或非 edit mode 时不渲染 Agent toolbar 入口", async () => {
    const withoutRuntime = await mountEditorShell({ storeId: "shell-no-runtime" });
    expect(queryButton("Agent")).toBeNull();
    withoutRuntime.unmount();

    const displayRuntime = createRuntime(buildRuntimeResponse());
    const displayMode = await mountEditorShell({
      storeId: "shell-display-runtime",
      runtime: displayRuntime,
      mode: EditorMode.DISPLAY,
    });
    expect(queryButton("Agent")).toBeNull();
    displayMode.unmount();
  });

  it("edit mode + runtime 时点击 Agent 打开 drawer，关闭后焦点回到 toolbar button", async () => {
    const mounted = await mountEditorShell({
      storeId: "shell-open-agent",
      runtime: createRuntime(buildRuntimeResponse()),
    });

    const agentButton = findButton("Agent");
    agentButton.click();
    await nextTick();
    await nextTick();

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.activeElement?.tagName).toBe("TEXTAREA");

    findButton("Close").click();
    await nextTick();
    await nextTick();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(agentButton);
    mounted.unmount();
  });

  it("runtime prop 变为 null 后关闭 drawer 并 reset review", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const runtimeRef = ref<AgentRuntimeClient | null>(createRuntime(buildRuntimeResponse()));
    const app = createApp(
      defineComponent({
        setup() {
          return () =>
            h(EditorShell, {
              storeId: "shell-runtime-null",
              locale: EditorLocale.EN_US,
              agentRuntime: runtimeRef.value,
            });
        },
      }),
    );
    app.use(pinia);
    app.mount(container);
    await nextTick();

    findButton("Agent").click();
    await nextTick();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

    runtimeRef.value = null;
    await nextTick();
    await nextTick();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    app.unmount();
  });

  it("stub runtime proposal confirm 后通过 store 写入一次 history checkpoint", async () => {
    const storeId = "shell-agent-apply";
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
    const mounted = await mountEditorShell({
      storeId,
      runtime,
      agentTarget: { kind: "rect", rect: { x: 0, y: 0, width: 500, height: 500 } },
      materials: [buildMaterial("pump", "Pump")],
    });
    const store = createEditorStore(storeId)();

    findButton("Agent").click();
    await nextTick();
    const textarea = document.body.querySelector("textarea");
    expect(textarea).not.toBeNull();
    if (!textarea) return;
    textarea.value = "Create a pump";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    const runButton = findButton("Run");
    expect(runButton.disabled).toBe(false);
    runButton.click();
    await flushAgentUi();

    const applyButton = findButton("Apply");
    expect(applyButton.disabled).toBe(false);
    applyButton.click();
    await nextTick();

    expect(store.nodes).toHaveLength(1);
    expect(store.history.past.length).toBe(1);
    mounted.unmount();
  });
});
