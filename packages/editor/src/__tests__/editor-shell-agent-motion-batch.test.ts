import { createPinia } from "pinia";
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";
import { createAgentClient, createEditorToolExecutor } from "@ek-aiot/2d-editor-agent";
import {
  collectRequiredBindingSources,
  createHeadlessEditor,
  parseEditorDocumentJson,
  type DataDeviceRealtimeItem,
  type DataRequestExecutor,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import type { EditorAgentConfigInput } from "../app/agent";
import { createVueEditorToolPort } from "../app/agent/editorToolExecutor";
import { createEditorStore } from "../stores/editor.store";
import { EditorMode } from "../types/interaction";

type TestStageStub = Pick<
  StageHandle,
  | "setAgentHighlights"
  | "clearAgentHighlights"
  | "setConnectionPortClarification"
  | "setConnectionPortEditTarget"
  | "setMotionSources"
  | "fitToWorld"
  | "inspectMotion"
>;
const stageRef = vi.hoisted(() => ({ current: null as TestStageStub | null }));

vi.mock("../canvas/CanvasHost.vue", () => ({
  default: {
    emits: ["ready"],
    setup(
      _props: Record<string, never>,
      { emit }: { emit: (event: "ready", handle: TestStageStub) => void },
    ) {
      if (stageRef.current) emit("ready", stageRef.current);
      return () => h("main", { "data-testid": "canvas-host" });
    },
  },
}));
vi.mock("../app/components/EditorToolbar.vue", () => ({
  default: { template: '<header data-testid="editor-toolbar" />' },
}));
vi.mock("../app/components/MaterialPanel.vue", () => ({
  default: { template: '<aside data-testid="material-panel" />' },
}));
vi.mock("../app/components/RightSidebar.vue", () => ({
  default: { template: '<aside data-testid="properties-panel" />' },
}));
vi.mock("../app/components/dataSources/DataSourcesPanel.vue", () => ({
  default: { template: '<div data-testid="data-sources-panel" />' },
}));

const capabilities: AgentCapabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

const pumpMaterial: MaterialItem = {
  type: "pump",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};

function createPumpNode(id: string, name: string, x: number): NodeInstance {
  return {
    id,
    type: "pump",
    name,
    visual: {
      x,
      y: 100,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#3b82f6",
      stroke: "#1d4ed8",
      strokeWidth: 1,
    },
    businessData: { dataBindings: [] },
  };
}

class MotionBatchTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  subscriber?: AgentEventSubscriber;
  private sequence = 0;

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.create") {
      this.emit(command.conversationId, undefined, "conversation.created", {
        title: "批量动效会话",
      });
      this.emit(command.conversationId, undefined, "conversation.selected", {});
    }
    return { status: "accepted", conversationId: command.conversationId };
  }

  subscribe(_request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return { unsubscribe: () => undefined };
  }

  emit(
    conversationId: string,
    turnId: string | undefined,
    eventType: string,
    payload: Record<string, unknown>,
    batchId?: string,
  ) {
    const seq = ++this.sequence;
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `ev-${seq}`,
      cursor: String(seq),
      eventType,
      documentRef: "doc-motion-batch-vue",
      conversationId,
      ...(turnId ? { turnId } : {}),
      ...(batchId ? { batchId } : {}),
      occurredAt: "2026-12-24T08:00:00.000Z",
      causationId: `cmd-${seq}`,
      correlationId: turnId ?? conversationId,
      payload,
    } as never);
  }
}

async function flushAsync(turns = 6): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await nextTick();
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 25));
  for (let i = 0; i < turns; i += 1) {
    await nextTick();
    await Promise.resolve();
  }
}

function buildPumpGroupDoc(pumpCount: number): EditorDocument {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.canvas.motion = { purpose: "monitoring" };
  doc.dataSources.connections["conn-1"] = {
    id: "conn-1",
    name: "冷站接口",
    baseUrl: "https://internal.example.local/api",
    timeoutMs: 5000,
    auth: { kind: "bearer", credentialRef: "SECRET_REF_71_VUE" },
    headers: {},
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  doc.dataSources.connections["conn-header"] = {
    id: "conn-header",
    name: "总管接口",
    baseUrl: "https://header.example.local/api",
    timeoutMs: 5000,
    auth: { kind: "none" },
    headers: {},
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };

  const src = createPumpNode("pump-src", "基准泵", 40);
  src.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      target: { kind: "impeller", partId: "impeller-1", version: "1" },
      feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
      parameter: { source: "direct", target: "rpm", propertyId: "rpm", followMs: 0 },
      directionInput: {
        device: { connectionId: "conn-header", deviceId: "header-1" },
        propertyId: "dir",
        source: "direct",
        points: "",
      },
    },
  };
  doc.nodes.push(src);
  doc.dataSources.bindings["pump-src"] = {
    nodeId: "pump-src",
    connectionId: "conn-1",
    deviceId: "dev-src",
  };
  for (let i = 1; i <= pumpCount; i += 1) {
    const id = `pump-${i}`;
    doc.nodes.push(createPumpNode(id, `${i}#循环泵`, 100 + i * 20));
    doc.dataSources.bindings[id] = {
      nodeId: id,
      connectionId: "conn-1",
      deviceId: `dev-${i}`,
    };
  }
  return doc;
}

function buildDeviceMap(pumpCount: number, missingRpmIndices: number[]) {
  const missingSet = new Set(missingRpmIndices);
  const devices = new Map<string, DataDeviceRealtimeItem>([
    [
      "conn-header:header-1",
      {
        deviceId: "header-1",
        runningStatus: 42,
        runningStatusEnum: [{ value: 42, desc: "运行" }],
        data: [{ key: "dir", desc: "方向", valueType: "number", value: 1, unit: "" }],
      },
    ],
    [
      "conn-1:dev-src",
      {
        deviceId: "dev-src",
        runningStatus: 42,
        runningStatusEnum: [
          { value: 42, desc: "运行" },
          { value: 17, desc: "停机" },
        ],
        data: [{ key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "rpm" }],
      },
    ],
  ]);
  for (let i = 1; i <= pumpCount; i += 1) {
    const devId = `dev-${i}`;
    devices.set(`conn-1:${devId}`, {
      deviceId: devId,
      runningStatus: 42,
      runningStatusEnum: [
        { value: 42, desc: "运行" },
        { value: 17, desc: "停机" },
      ],
      data: missingSet.has(i)
        ? [{ key: "speed", desc: "转速备选", valueType: "number", value: 25, unit: "rpm" }]
        : [{ key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "rpm" }],
    });
  }
  return devices;
}

function buildDataRequestExecutor(devices: Map<string, DataDeviceRealtimeItem>) {
  return vi.fn<DataRequestExecutor>(async (request) => {
    const isHeader = request.url.includes("header.example.local");
    const prefix = isHeader ? "conn-header:" : "conn-1:";
    const records = [...devices.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, item]) => item);
    const isList = request.url.includes("/devices");
    const payload = isList
      ? {
          code: 0,
          data: records.map((item) => ({ deviceId: item.deviceId, deviceName: item.deviceId })),
        }
      : { code: 0, data: records };
    return {
      status: 200,
      contentType: "application/json",
      headers: {},
      body: JSON.stringify(payload),
    };
  });
}

afterEach(() => {
  document.body.innerHTML = "";
  stageRef.current = null;
});

describe("Vue EditorShell Agent batch motion adaptation & presets (#71)", () => {
  it("runs mounted EditorShell read-only/mode guards and live batch preview, then executes 20-pump preset save + >=10 approval + tampering guard + 18-pump apply + batch undo", async () => {
    const pinia = createPinia();
    const store = createEditorStore("vue-motion-batch-20")(pinia);
    store.setMaterials([pumpMaterial]);
    store.resetDocument(buildPumpGroupDoc(20), "seed");
    const baselineDoc = store.exportDocument();

    const devices = buildDeviceMap(20, [19, 20]);
    const dataRequestExecutor = buildDataRequestExecutor(devices);
    const shellTransport = new MotionBatchTransport();
    const shellCommit = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const agentConfig: EditorAgentConfigInput = {
      documentRef: "doc-motion-batch-vue",
      transport: shellTransport,
      serverCapabilities: capabilities,
      documentCommitAdapter: { commitAgentDocument: shellCommit },
      onDiagnostic: vi.fn(),
    };

    stageRef.current = {
      setAgentHighlights: vi.fn(),
      clearAgentHighlights: vi.fn(),
      setConnectionPortClarification: vi.fn(),
      setConnectionPortEditTarget: vi.fn(),
      setMotionSources: vi.fn(),
      fitToWorld: vi.fn(),
      inspectMotion: () => undefined,
    };

    const modeRef = ref<
      typeof EditorMode.EDIT | typeof EditorMode.PREVIEW | typeof EditorMode.DISPLAY
    >(EditorMode.EDIT);
    const readOnlyRef = ref(true);
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(EditorShell, {
          storeId: "vue-motion-batch-20",
          mode: modeRef.value,
          readOnly: readOnlyRef.value,
          materials: [pumpMaterial],
          agent: agentConfig,
          dataRequestExecutor,
        }),
    });
    app.use(pinia);
    app.mount(host);
    await flushAsync();

    const shellConvId = shellTransport.commands.find(
      (c) => c.commandType === "conversation.create",
    )?.conversationId;
    if (!shellConvId) throw new Error("Expected conversation.create");

    // In edit + readOnly mode: adapt preview refuses to guess unsampled devices (needsRepair: 20),
    // visual preview succeeds, and write is rejected with read_only_mode
    const all20 = Array.from({ length: 20 }, (_, idx) => `pump-${idx + 1}`);
    shellTransport.emit(shellConvId, "turn-ro", "tool_call.requested", {
      summary: "只读预检 20 台泵（未取样不猜测）",
      toolCall: {
        toolCallId: "shell-preview-ro",
        name: "motion.batch.preview",
        arguments: {
          source: { kind: "node", nodeId: "pump-src" },
          targetIds: all20,
          mode: "adapt",
        },
      },
    });
    shellTransport.emit(shellConvId, "turn-ro", "tool_call.requested", {
      summary: "只读模式尝试批量写入",
      argumentsHash: "a".repeat(64),
      toolCall: {
        toolCallId: "shell-apply-ro",
        name: "motion.batch.apply",
        arguments: {
          source: { kind: "node", nodeId: "pump-src" },
          targetIds: ["pump-1"],
          expectedRevision: store.documentRevision,
          fencingToken: 1,
        },
      },
    });
    await flushAsync();

    expect(
      shellTransport.commands.find(
        (c) =>
          c.commandType === "tool.result" && c.payload.result.toolCallId === "shell-preview-ro",
      ),
    ).toMatchObject({
      commandType: "tool.result",
      payload: {
        result: {
          status: "noop",
          data: {
            counts: { requested: 20, compatible: 0, needsRepair: 20 },
          },
        },
      },
    });
    expect(
      shellTransport.commands.find(
        (c) => c.commandType === "tool.result" && c.payload.result.toolCallId === "shell-apply-ro",
      ),
    ).toMatchObject({
      commandType: "tool.result",
      payload: {
        result: { status: "rejected", data: { error: { code: "read_only_mode" } } },
      },
    });
    expect(shellCommit).not.toHaveBeenCalled();

    // Non-edit modes hide Agent workspace
    readOnlyRef.value = false;
    modeRef.value = EditorMode.PREVIEW;
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    modeRef.value = EditorMode.DISPLAY;
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    app.unmount();

    // Full AgentClient over real Vue EditorToolPort for write lease, preset save, >=10 approval, tampering, receipt, and batch undo
    const port = createVueEditorToolPort({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
      motion: { lookupDevice: (c, d) => devices.get(`${c}:${d}`) ?? null },
      canWrite: () => true,
    });
    const executor = createEditorToolExecutor({ port });
    const transport = new MotionBatchTransport();
    const commitAgentDocument = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const client = createAgentClient({
      config: {
        documentRef: "doc-motion-batch-vue",
        transport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument },
        onDiagnostic: vi.fn(),
      },
      ownerId: "e2e-vue-owner",
      toolPort: executor,
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await client.start();
    const convId = transport.commands.find(
      (c) => c.commandType === "conversation.create",
    )!.conversationId;
    transport.emit(convId, undefined, "write_lease.acquired", {
      ownerId: "e2e-vue-owner",
      fencingToken: 11,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });

    // 1. Save custom preset
    transport.emit(convId, "turn-20", "turn.started", { status: "running" });
    transport.emit(convId, "turn-20", "tool_call.requested", {
      summary: "创建自定义水泵预设",
      argumentsHash: "1".repeat(64),
      toolCall: {
        toolCallId: "tc-save-preset",
        name: "motion.preset.save",
        arguments: {
          sourceNodeId: "pump-src",
          name: "冷站循环泵自定义预设",
          kind: "preset",
          expectedRevision: store.documentRevision,
          fencingToken: 11,
        },
      },
    });
    await flushAsync();
    const saveReceipt = transport.commands.find(
      (c) => c.commandType === "tool.receipt" && c.payload.receipt.toolCallId === "tc-save-preset",
    );
    if (saveReceipt?.commandType !== "tool.receipt") throw new Error("expected receipt");
    const batchId = saveReceipt.payload.receipt.batchId;
    const entryId = (saveReceipt.payload.receipt.result.data as { entryId: string }).entryId;

    // 2. Preview 20 pumps using saved preset
    transport.emit(convId, "turn-20", "tool_call.requested", {
      summary: "预检 20 台泵套用自定义预设",
      toolCall: {
        toolCallId: "tc-preview-20",
        name: "motion.batch.preview",
        arguments: {
          source: { kind: "library", entryId },
          targetIds: all20,
          mode: "adapt",
          merge: "append",
        },
      },
    });
    await flushAsync();
    const previewCmd = transport.commands.find(
      (c) => c.commandType === "tool.result" && c.payload.result.toolCallId === "tc-preview-20",
    );
    expect(previewCmd).toMatchObject({
      commandType: "tool.result",
      payload: {
        result: {
          status: "noop",
          data: {
            counts: { requested: 20, compatible: 18, needsRepair: 2 },
            compatibleTargetIds: all20.slice(0, 18),
            needsRepairTargetIds: ["pump-19", "pump-20"],
            referenceChanges: { connectionIds: ["conn-1", "conn-header"] },
            impact: {
              affectedObjectCount: 18,
              documentObjectCount: 21,
              requiresApproval: true,
              approvalReasons: ["at_least_10_objects", "at_least_3_and_quarter_document"],
            },
          },
        },
      },
    });

    // 3. Batch apply 18 compatible pumps -> requires approval -> tampered target rejected -> approved succeeds
    const apply18Call = {
      toolCallId: "tc-apply-18",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId },
        targetIds: all20.slice(0, 18),
        mode: "adapt",
        merge: "append",
        expectedRevision: store.documentRevision,
        fencingToken: 11,
      },
    } as const;
    transport.emit(
      convId,
      "turn-20",
      "tool_call.requested",
      {
        summary: "批量应用至 18 台兼容泵",
        argumentsHash: "2".repeat(64),
        toolCall: apply18Call,
      },
      batchId,
    );
    await flushAsync();

    const approvalCmd = transport.commands.find(
      (c) =>
        c.commandType === "tool.request_approval" &&
        c.payload.proposal.toolCallId === "tc-apply-18",
    );
    if (approvalCmd?.commandType !== "tool.request_approval") throw new Error("expected approval");
    const proposal = approvalCmd.payload.proposal;
    expect(proposal.impact.affectedObjectCount).toBe(18);
    expect(store.document.nodes.find((n) => n.id === "pump-1")?.motion).toBeUndefined();

    transport.emit(convId, "turn-20", "tool_call.approval_resolved", {
      proposalId: proposal.proposalId,
      toolCallId: "tc-apply-18",
      decision: "approved",
    });

    // Changing targets invalidates approval
    transport.emit(
      convId,
      "turn-20",
      "tool_call.requested",
      {
        summary: "篡改目标列表",
        approvedProposalId: proposal.proposalId,
        argumentsHash: "3".repeat(64),
        toolCall: {
          ...apply18Call,
          toolCallId: "tc-apply-tampered",
          arguments: {
            ...apply18Call.arguments,
            targetIds: [...all20.slice(0, 17), "pump-19"],
          },
        },
      },
      batchId,
    );
    await flushAsync();
    expect(
      transport.commands.some(
        (c) =>
          c.commandType === "tool.result" &&
          c.payload.result.toolCallId === "tc-apply-tampered" &&
          c.payload.result.status === "rejected" &&
          "error" in c.payload.result.data &&
          c.payload.result.data.error.code === "stale_approval",
      ),
    ).toBe(true);
    expect(store.document.nodes.find((n) => n.id === "pump-1")?.motion).toBeUndefined();

    // Exact approved 18-target call executes and commits
    transport.emit(
      convId,
      "turn-20",
      "tool_call.requested",
      {
        summary: "执行已批准 18 台兼容泵",
        approvedProposalId: proposal.proposalId,
        argumentsHash: "2".repeat(64),
        toolCall: apply18Call,
      },
      batchId,
    );
    await flushAsync();

    expect(
      transport.commands.some(
        (c) => c.commandType === "tool.receipt" && c.payload.receipt.toolCallId === "tc-apply-18",
      ),
    ).toBe(true);
    const afterDoc = store.exportDocument();
    const rpmDevices = new Set(
      collectRequiredBindingSources(afterDoc)
        .filter((s) => s.propertyId === "rpm")
        .map((s) => s.deviceId),
    );
    expect(rpmDevices).toEqual(
      new Set(["dev-src", ...Array.from({ length: 18 }, (_, i) => `dev-${i + 1}`)]),
    );
    expect(
      afterDoc.nodes.find((n) => n.id === "pump-1")?.motion?.rotation?.directionInput?.device,
    ).toEqual({ connectionId: "conn-header", deviceId: "header-1" });
    expect(afterDoc.nodes.find((n) => n.id === "pump-19")?.motion).toBeUndefined();
    expect(afterDoc.nodes.find((n) => n.id === "pump-20")?.motion).toBeUndefined();
    expect(parseEditorDocumentJson(JSON.stringify(afterDoc)).ok).toBe(true);

    // Batch undo at history tip undoes preset save + 18 pump rules together
    expect(store.canUndoBatch(batchId)).toBe(true);
    expect(store.undoBatch(batchId).status).toBe("changed");
    expect(store.exportDocument()).toEqual(baselineDoc);

    // Zero non-GET requests and zero credential leaks
    for (const [req] of dataRequestExecutor.mock.calls) {
      expect(req.method).toBe("GET");
    }
    expect(JSON.stringify(transport.commands)).not.toContain("SECRET_REF_71_VUE");
    expect(JSON.stringify(shellTransport.commands)).not.toContain("SECRET_REF_71_VUE");
    client.dispose();
  });

  it("enforces >=3 & >=25% threshold, rejection & withdrawal safety, Q12 shared template publish/detach, and partial failure honest report + batch undo", async () => {
    const pinia = createPinia();
    const store = createEditorStore("vue-motion-batch-guard")(pinia);
    store.setMaterials([pumpMaterial]);
    store.resetDocument(buildPumpGroupDoc(11), "seed"); // 12 objects total
    const baselineDoc = store.exportDocument();
    const devices = buildDeviceMap(11, []);

    const port = createVueEditorToolPort({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
      motion: { lookupDevice: (c, d) => devices.get(`${c}:${d}`) ?? null },
      canWrite: () => true,
    });
    const executor = createEditorToolExecutor({ port });
    const transport = new MotionBatchTransport();
    let failNextCommit = false;
    const commitAgentDocument = vi.fn(async (req: { afterRevision: number }) => {
      if (failNextCommit) {
        failNextCommit = false;
        throw new Error("host commit conflict");
      }
      return { commitId: `commit-${req.afterRevision}`, revision: req.afterRevision };
    });
    const client = createAgentClient({
      config: {
        documentRef: "doc-motion-batch-vue",
        transport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument },
        onDiagnostic: vi.fn(),
      },
      ownerId: "e2e-vue-guard",
      toolPort: executor,
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await client.start();
    const convId = transport.commands.find(
      (c) => c.commandType === "conversation.create",
    )!.conversationId;
    transport.emit(convId, undefined, "write_lease.acquired", {
      ownerId: "e2e-vue-guard",
      fencingToken: 22,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });

    // Threshold 2: 3 of 12 (25%) requires approval; rejecting or withdrawing never writes
    transport.emit(convId, "turn-reject", "turn.started", { status: "running" });
    const threeTargetsCall = {
      toolCallId: "tc-3-of-12-reject",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "node", nodeId: "pump-src" },
        targetIds: ["pump-1", "pump-2", "pump-3"],
        expectedRevision: store.documentRevision,
        fencingToken: 22,
      },
    } as const;
    transport.emit(convId, "turn-reject", "tool_call.requested", {
      summary: "批量配置 3/12 台泵",
      argumentsHash: "4".repeat(64),
      toolCall: threeTargetsCall,
    });
    await flushAsync();
    const rejectProposal = client.getSnapshot().pendingApproval!.proposal;
    expect(rejectProposal.impact).toMatchObject({
      affectedObjectCount: 3,
      documentObjectCount: 12,
      documentFraction: 0.25,
    });
    await expect(client.rejectActionProposal()).resolves.toBe(true);
    transport.emit(convId, "turn-reject", "tool_call.requested", {
      summary: "拒绝后重放",
      approvedProposalId: rejectProposal.proposalId,
      argumentsHash: "4".repeat(64),
      toolCall: threeTargetsCall,
    });
    await flushAsync();
    expect(store.exportDocument()).toEqual(baselineDoc);

    // Withdrawal via stopTurn
    transport.emit(convId, "turn-withdraw", "turn.started", { status: "running" });
    const withdrawCall = { ...threeTargetsCall, toolCallId: "tc-3-of-12-withdraw" } as const;
    transport.emit(convId, "turn-withdraw", "tool_call.requested", {
      summary: "批量配置 3/12 后撤回",
      argumentsHash: "5".repeat(64),
      toolCall: withdrawCall,
    });
    await flushAsync();
    const withdrawProposalId = client.getSnapshot().pendingApproval!.proposal.proposalId;
    await expect(client.stopTurn()).resolves.toBe(true);
    transport.emit(convId, "turn-withdraw", "turn.stopped", { status: "stopped" });
    transport.emit(convId, "turn-withdraw", "tool_call.requested", {
      summary: "撤回后迟到执行",
      approvedProposalId: withdrawProposalId,
      argumentsHash: "5".repeat(64),
      toolCall: withdrawCall,
    });
    await flushAsync();
    expect(store.exportDocument()).toEqual(baselineDoc);

    // Partial failure: Step 1 saves shared template (commits), Step 2 batch apply (2/12 -> auto) fails host commit -> rollback + partialTurn + batch undo
    transport.emit(convId, "turn-partial", "turn.started", { status: "running" });
    transport.emit(convId, "turn-partial", "tool_call.requested", {
      summary: "保存共享泵模板",
      argumentsHash: "6".repeat(64),
      toolCall: {
        toolCallId: "tc-save-tpl",
        name: "motion.preset.save",
        arguments: {
          sourceNodeId: "pump-src",
          name: "共享泵模板",
          kind: "template",
          expectedRevision: store.documentRevision,
          fencingToken: 22,
        },
      },
    });
    await flushAsync();
    const tplReceipt = transport.commands.find(
      (c) => c.commandType === "tool.receipt" && c.payload.receipt.toolCallId === "tc-save-tpl",
    );
    if (tplReceipt?.commandType !== "tool.receipt") throw new Error("expected tpl receipt");
    const partialBatchId = tplReceipt.payload.receipt.batchId;
    const entryId = (tplReceipt.payload.receipt.result.data as { entryId: string }).entryId;

    failNextCommit = true;
    transport.emit(
      convId,
      "turn-partial",
      "tool_call.requested",
      {
        summary: "批量应用 2 台泵（宿主提交失败）",
        argumentsHash: "7".repeat(64),
        toolCall: {
          toolCallId: "tc-apply-fail",
          name: "motion.batch.apply",
          arguments: {
            source: { kind: "library", entryId },
            targetIds: ["pump-1", "pump-2"],
            expectedRevision: store.documentRevision,
            fencingToken: 22,
          },
        },
      },
      partialBatchId,
    );
    await flushAsync();
    expect(
      transport.commands.some(
        (c) =>
          c.commandType === "tool.result" &&
          c.payload.result.toolCallId === "tc-apply-fail" &&
          c.payload.result.status === "failed" &&
          "error" in c.payload.result.data &&
          c.payload.result.data.error.code === "document_commit_failed",
      ),
    ).toBe(true);
    expect(store.document.nodes.find((n) => n.id === "pump-1")?.motion).toBeUndefined();
    expect(store.document.canvas.motion?.library).toHaveLength(1);

    transport.emit(
      convId,
      "turn-partial",
      "turn.partially_completed",
      {
        status: "partially_completed",
        completed: [
          { toolCallId: "tc-save-tpl", name: "motion.preset.save", summary: "已创建共享模板。" },
        ],
        incomplete: [
          {
            toolCallId: "tc-apply-fail",
            name: "motion.batch.apply",
            summary: "宿主文档提交失败，已恢复最后确认状态。",
          },
        ],
        error: { code: "document_commit_failed", message: "host commit conflict" },
      },
      partialBatchId,
    );
    expect(client.getSnapshot().partialTurn).toMatchObject({
      batchId: partialBatchId,
      completed: [{ toolCallId: "tc-save-tpl" }],
      incomplete: [{ toolCallId: "tc-apply-fail" }],
    });
    expect(client.canUndoPartialResults()).toBe(true);
    expect(client.undoPartialResults()).toBe(true);
    expect(store.exportDocument()).toEqual(baselineDoc);
    client.dispose();
  });
});
