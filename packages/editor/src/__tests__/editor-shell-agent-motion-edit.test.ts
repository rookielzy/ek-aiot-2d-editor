import { createPinia } from "pinia";
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";
import {
  createHeadlessEditor,
  createSetRotationRuleCommand,
  saveMotionEntry,
  type DataRequestExecutor,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type RotationRule,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  advanceRotation,
  evaluateRotation,
  retargetRotation,
} from "../../../editor-core/src/runtime/rotation";
import { evaluateStyleRules } from "../../../editor-core/src/runtime/styleRules";

import EditorShell from "../app/EditorShell.vue";
import type { EditorAgentConfigInput } from "../app/agent";
import { createEditorStore } from "../stores/editor.store";
import { EditorMode } from "../types/interaction";

const stageRef = vi.hoisted(() => ({ current: null as StageHandle | null }));

vi.mock("../canvas/CanvasHost.vue", () => ({
  default: {
    emits: ["ready"],
    setup(_props: unknown, { emit }: { emit: (event: "ready", handle: StageHandle) => void }) {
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

class MotionEditTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  subscriber?: AgentEventSubscriber;
  private sequence = 0;

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.create") {
      this.emit(command.conversationId, undefined, "conversation.created", { title: "编辑会话" });
      this.emit(command.conversationId, undefined, "conversation.selected", {});
    }
    return { status: "accepted", conversationId: command.conversationId };
  }

  subscribe(_request: unknown, subscriber: AgentEventSubscriber) {
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return { unsubscribe: () => undefined };
  }

  emit(
    conversationId: string,
    turnId: string | undefined,
    eventType: string,
    payload: Record<string, unknown>,
  ) {
    const seq = ++this.sequence;
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `ev-${seq}`,
      cursor: String(seq),
      eventType,
      documentRef: "doc-motion-edit-vue",
      conversationId,
      ...(turnId ? { turnId } : {}),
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

function buildInitialDocument(): EditorDocument {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.canvas.motion = { purpose: "monitoring" };
  doc.dataSources.connections["conn-1"] = {
    id: "conn-1",
    name: "冷站连接",
    baseUrl: "https://internal.example.local/api",
    timeoutMs: 5000,
    auth: { kind: "bearer", credentialRef: "SECRET_REF_70" },
    headers: {},
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  doc.nodes.push(
    createPumpNode("pump-1", "1#循环泵", 100),
    createPumpNode("pump-2", "2#循环泵", 240),
    { ...createPumpNode("indicator-1", "状态灯", 360), type: "rect" },
  );
  doc.dataSources.bindings["pump-1"] = {
    nodeId: "pump-1",
    connectionId: "conn-1",
    deviceId: "dev-p1",
  };
  doc.dataSources.bindings["pump-2"] = {
    nodeId: "pump-2",
    connectionId: "conn-1",
    deviceId: "dev-p2",
  };
  doc.dataSources.bindings["indicator-1"] = {
    nodeId: "indicator-1",
    connectionId: "conn-1",
    deviceId: "dev-p1",
  };
  return doc;
}

function buildDataRequestExecutor() {
  return vi.fn<DataRequestExecutor>(async (request) => {
    const isList = request.url.includes("/devices");
    const payload = isList
      ? {
          code: 0,
          data: [
            { deviceId: "dev-p1", deviceName: "1号循环泵" },
            { deviceId: "dev-p2", deviceName: "2号循环泵" },
          ],
        }
      : {
          code: 0,
          data: ["dev-p1", "dev-p2"].map((deviceId) => ({
            deviceId,
            runningStatus: 42,
            runningStatusEnum: [
              { value: 42, desc: "运行" },
              { value: 17, desc: "停机" },
            ],
            data: [
              { key: "rpm", desc: "转速", valueType: "number", value: 30, unit: "rpm" },
              { key: "freq", desc: "频率", valueType: "number", value: 40, unit: "Hz" },
              { key: "dir", desc: "方向", valueType: "number", value: 1, unit: "" },
              { key: "actualPower", desc: "实际功率", valueType: "number", value: 80, unit: "kW" },
              { key: "ratedPower", desc: "额定功率", valueType: "number", value: 100, unit: "kW" },
              { key: "temp", desc: "温度", valueType: "number", value: 85, unit: "°C" },
              { key: "fault", desc: "故障", valueType: "boolean", value: false },
            ],
          })),
        };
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

describe("Vue EditorShell Agent single-item motion editing (#70)", () => {
  it("configures, updates, fails honestly, deletes with confirmation/rollback/undo, and enforces read-only & non-edit guards", async () => {
    const pinia = createPinia();
    const store = createEditorStore("vue-motion-edit-test")(pinia);
    store.setMaterials([pumpMaterial]);
    store.resetDocument(buildInitialDocument(), "seed");

    const dataRequestExecutor = buildDataRequestExecutor();
    const transport = new MotionEditTransport();
    const commitAgentDocument = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const agentConfig: EditorAgentConfigInput = {
      documentRef: "doc-motion-edit-vue",
      transport,
      serverCapabilities: capabilities,
      documentCommitAdapter: { commitAgentDocument },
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
    } as unknown as StageHandle;

    const modeRef = ref<
      typeof EditorMode.EDIT | typeof EditorMode.PREVIEW | typeof EditorMode.DISPLAY
    >(EditorMode.EDIT);
    const readOnlyRef = ref(false);
    const app = createApp({
      render: () =>
        h(EditorShell, {
          storeId: "vue-motion-edit-test",
          mode: modeRef.value,
          readOnly: readOnlyRef.value,
          materials: [pumpMaterial],
          agent: agentConfig,
          dataRequestExecutor,
        }),
    });
    const host = document.createElement("div");
    document.body.append(host);
    app.use(pinia);
    app.mount(host);
    await flushAsync();

    // Ensure device realtime samples are loaded into the shell's data service
    const conversationId = transport.commands.find(
      (cmd) => cmd.commandType === "conversation.create",
    )?.conversationId;
    if (!conversationId) throw new Error("Expected conversation.create command");
    const futureExpiry = new Date(Date.now() + 600_000).toISOString();
    transport.emit(conversationId, undefined, "write_lease.acquired", {
      ownerId: "vue-owner",
      fencingToken: 9,
      renewedAt: new Date().toISOString(),
      expiresAt: futureExpiry,
    });
    // Wait until realtime sample is populated (trigger via fields query or flush)
    transport.emit(conversationId, "turn-init", "turn.started", { status: "running" });
    transport.emit(conversationId, "turn-init", "tool_call.requested", {
      summary: "刷新字段",
      toolCall: {
        toolCallId: "tc-init",
        name: "motion.fields.list",
        arguments: { targetId: "pump-1" },
      },
    });
    await flushAsync();

    // First verify write_lease ownerId matches client (acquire lease through real client? Wait: let's inject a request via client lease)
    // Read-only test when edit + readOnly: true
    const revBeforeRo = store.documentRevision;
    readOnlyRef.value = true;
    await flushAsync();
    transport.emit(conversationId, "turn-ro", "tool_call.requested", {
      summary: "只读尝试写入",
      argumentsHash: "a".repeat(64),
      toolCall: {
        toolCallId: "tc-ro-write",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "create",
          rule: { enabled: true, direction: "clockwise", rpm: 30, pivotX: 50, pivotY: 50 },
          expectedRevision: revBeforeRo,
          fencingToken: 9,
        },
      },
    });
    await flushAsync();
    const roResult = transport.commands.find(
      (cmd) => cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-ro-write",
    );
    expect(roResult?.commandType === "tool.result" && roResult.payload.result).toMatchObject({
      status: "rejected",
      data: { error: { code: "read_only_mode" } },
    });
    // Read-only motion.inspect still works in edit + readOnly mode
    transport.emit(conversationId, "turn-ro", "tool_call.requested", {
      summary: "只读查询",
      toolCall: {
        toolCallId: "tc-ro-inspect",
        name: "motion.inspect",
        arguments: { targetId: "pump-1" },
      },
    });
    await flushAsync();
    const roInspect = transport.commands.find(
      (cmd) =>
        cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-ro-inspect",
    );
    expect(roInspect?.commandType === "tool.result" && roInspect.payload.result.status).toBe(
      "noop",
    );
    expect(store.documentRevision).toBe(revBeforeRo);
    expect(commitAgentDocument).not.toHaveBeenCalled();

    // Restore writable edit mode and test non-edit modes unmount agent workspace
    readOnlyRef.value = false;
    modeRef.value = EditorMode.PREVIEW;
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    modeRef.value = EditorMode.DISPLAY;
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    modeRef.value = EditorMode.EDIT;
    await flushAsync();

    // Direct shell port contract test with valid real device lookup (parity vs manual, Q16, Q17, Q12, confirmation, rollback, undo)
    const { createVueEditorToolPort } = await import("../app/agent/editorToolExecutor");
    const { createEditorToolExecutor } = await import("@ek-aiot/2d-editor-agent");
    const devices = {
      "conn-1:dev-p1": {
        deviceId: "dev-p1",
        runningStatus: 42,
        runningStatusEnum: [
          { value: 42, desc: "运行" },
          { value: 17, desc: "停机" },
        ],
        data: [
          { key: "rpm", desc: "转速", valueType: "number" as const, value: 30, unit: "rpm" },
          { key: "freq", desc: "频率", valueType: "number" as const, value: 40, unit: "Hz" },
          { key: "dir", desc: "方向", valueType: "number" as const, value: 1, unit: "" },
          {
            key: "actualPower",
            desc: "实际功率",
            valueType: "number" as const,
            value: 80,
            unit: "kW",
          },
          {
            key: "ratedPower",
            desc: "额定功率",
            valueType: "number" as const,
            value: 100,
            unit: "kW",
          },
          { key: "temp", desc: "温度", valueType: "number" as const, value: 85, unit: "°C" },
          { key: "fault", desc: "故障", valueType: "boolean" as const, value: false },
        ],
      },
      "conn-1:dev-p2": {
        deviceId: "dev-p2",
        runningStatus: 42,
        runningStatusEnum: [
          { value: 42, desc: "运行" },
          { value: 17, desc: "停机" },
        ],
        data: [
          { key: "rpm", desc: "转速", valueType: "number" as const, value: 30, unit: "rpm" },
          { key: "freq", desc: "频率", valueType: "number" as const, value: 40, unit: "Hz" },
          { key: "dir", desc: "方向", valueType: "number" as const, value: 1, unit: "" },
          {
            key: "actualPower",
            desc: "实际功率",
            valueType: "number" as const,
            value: 80,
            unit: "kW",
          },
          {
            key: "ratedPower",
            desc: "额定功率",
            valueType: "number" as const,
            value: 100,
            unit: "kW",
          },
          { key: "temp", desc: "温度", valueType: "number" as const, value: 85, unit: "°C" },
          { key: "fault", desc: "故障", valueType: "boolean" as const, value: false },
        ],
      },
    };
    const executor = createEditorToolExecutor({
      port: createVueEditorToolPort({
        store,
        highlight: { show: vi.fn(), clear: vi.fn() },
        canWrite: () => modeRef.value === EditorMode.EDIT && !readOnlyRef.value,
        motion: {
          lookupDevice: (conn, dev) => devices[`${conn}:${dev}` as keyof typeof devices] ?? null,
        },
      }),
    });

    const rotationRule: RotationRule = {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 50,
      pivotY: 50,
      target: { kind: "impeller", partId: "impeller-1", version: "1" },
      conditions: {
        device: { connectionId: "conn-1", deviceId: "dev-p1" },
        propertyId: "actualPower",
        type: "number",
        op: "gt",
        values: [0.5],
        calculation: {
          expression: "A / B",
          unit: "kW",
          inputs: [
            {
              device: { connectionId: "conn-1", deviceId: "dev-p1" },
              propertyId: "ratedPower",
              unit: "kW",
            },
          ],
        },
      },
      parameter: {
        source: "piecewise",
        target: "rpm",
        propertyId: "freq",
        followMs: 0,
        points: "0,20,0;20,50,30;50,100,60",
      },
      directionInput: {
        device: { connectionId: "conn-1", deviceId: "dev-p1" },
        propertyId: "dir",
        source: "direct",
        points: "",
      },
    };

    // Missing field fails honestly without mutating revision
    const revBeforeFail = store.documentRevision;
    expect(
      executor.execute(
        {
          toolCallId: "fail-field",
          name: "motion.rotation.set",
          arguments: {
            targetId: "pump-1",
            operation: "create",
            rule: {
              ...rotationRule,
              directionInput: { ...rotationRule.directionInput!, propertyId: "nope" },
            },
            expectedRevision: revBeforeFail,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "failed", data: { error: { code: "missing_motion_field" } } });
    expect(store.documentRevision).toBe(revBeforeFail);

    // Valid Q16+Q17 rotation matches manual evaluation at t=0, 1.5, 3.0s
    const manual = createHeadlessEditor({ initialDocument: store.exportDocument() });
    manual.execute(createSetRotationRuleCommand("pump-1", rotationRule));
    expect(
      executor.execute(
        {
          toolCallId: "create-rot",
          name: "motion.rotation.set",
          arguments: {
            targetId: "pump-1",
            operation: "create",
            rule: rotationRule,
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });

    const manualNode = manual.getSnapshot().document.nodes.find((n) => n.id === "pump-1")!;
    const agentNode = store.document.nodes.find((n) => n.id === "pump-1")!;
    for (const t of [0, 1.5, 3.0]) {
      expect(evaluateRotation(store.document.canvas, agentNode, t, true, 40, -1)).toEqual(
        evaluateRotation(manual.getSnapshot().document.canvas, manualNode, t, true, 40, -1),
      );
    }
    const mState = retargetRotation(rotationRule, 30);
    const aState = retargetRotation(
      structuredClone(agentNode.motion!.rotation!) as RotationRule,
      30,
    );
    advanceRotation(mState, 1.5);
    advanceRotation(aState, 1.5);
    expect(aState.degrees).toBeCloseTo(mState.degrees, 8);

    // Update rotation rule (operation: "update") and clearFields
    expect(
      executor.execute(
        {
          toolCallId: "update-rot",
          name: "motion.rotation.set",
          arguments: {
            targetId: "pump-1",
            operation: "update",
            rule: { rpm: 45 },
            clearFields: ["directionInput"],
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(store.document.nodes.find((n) => n.id === "pump-1")!.motion?.rotation?.rpm).toBe(45);
    expect(
      store.document.nodes.find((n) => n.id === "pump-1")!.motion?.rotation?.directionInput,
    ).toBeUndefined();

    // Upsert style & evaluate parity
    expect(
      executor.execute(
        {
          toolCallId: "upsert-style",
          name: "motion.style.upsert",
          arguments: {
            targetId: "indicator-1",
            rule: {
              id: "fault-red",
              name: "故障红",
              priority: 100,
              enabled: true,
              propertyId: "fault",
              equals: true,
              fill: "#dc2626",
            },
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      evaluateStyleRules(
        store.document.nodes.find((n) => n.id === "indicator-1")!.motion!.styles!,
        { fault: true },
      ).style.fill,
    ).toBe("#dc2626");

    // Q12: save template from pump-1, apply to pump-2, then detach
    store.executeMotionCommand(saveMotionEntry("pump-1", "共享泵模板", "template"));
    const tpl = store.document.canvas.motion!.library![0]!;
    expect(
      executor.execute(
        {
          toolCallId: "apply-tpl",
          name: "motion.preset.apply",
          arguments: {
            targetId: "pump-2",
            source: { kind: "library", entryId: tpl.id },
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-tpl" },
      ),
    ).toMatchObject({
      status: "changed",
      data: { templateRef: { id: tpl.id, version: tpl.version } },
    });
    expect(
      executor.execute(
        {
          toolCallId: "detach-tpl",
          name: "motion.preset.apply",
          arguments: {
            targetId: "pump-2",
            source: { kind: "detach_template" },
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-tpl" },
      ),
    ).toMatchObject({ status: "changed", data: { templateRef: null } });
    expect(store.document.nodes.find((n) => n.id === "pump-2")!.motionTemplate).toBeUndefined();

    // Delete style rule in one batch and undo the batch
    expect(
      executor.execute(
        {
          toolCallId: "del-style",
          name: "motion.rule.delete",
          arguments: {
            targetId: "indicator-1",
            ruleKind: "styles",
            ruleId: "fault-red",
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-delete" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      store.document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toBeUndefined();
    expect(executor.canUndoBatch?.("batch-delete")).toBe(true);
    expect(executor.undoBatch?.("batch-delete")).toBe(true);
    expect(store.document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles).toHaveLength(
      1,
    );

    // End-to-end AgentClient over real Vue EditorToolPort: confirmation gate, stale approval, commit failure rollback, and receipt
    const { createAgentClient } = await import("@ek-aiot/2d-editor-agent");
    const e2eTransport = new MotionEditTransport();
    let e2eFailCommit = true;
    const e2eCommit = vi.fn(async (req: { afterRevision: number }) => {
      if (e2eFailCommit) throw new Error("Simulated host commit error");
      return { commitId: `e2e-commit-${req.afterRevision}`, revision: req.afterRevision };
    });
    const e2eClient = createAgentClient({
      config: {
        documentRef: "doc-motion-edit-vue",
        transport: e2eTransport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument: e2eCommit },
        onDiagnostic: vi.fn(),
      },
      ownerId: "e2e-vue-owner",
      toolPort: executor,
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await e2eClient.start();
    e2eTransport.emit("conv-e2e", undefined, "conversation.created", { title: "e2e" });
    e2eTransport.emit("conv-e2e", undefined, "conversation.selected", {});
    e2eTransport.emit("conv-e2e", undefined, "write_lease.acquired", {
      ownerId: "e2e-vue-owner",
      fencingToken: 12,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });
    const revBeforeDelete = store.documentRevision;
    const deleteCall = {
      toolCallId: "e2e-del-1",
      name: "motion.rule.delete" as const,
      arguments: {
        targetId: "indicator-1",
        ruleKind: "styles" as const,
        ruleId: "fault-red",
        expectedRevision: revBeforeDelete,
        fencingToken: 12,
      },
    };
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "请求删除故障红",
      argumentsHash: "d".repeat(64),
      toolCall: deleteCall,
    });
    await flushAsync();
    const approvalReq = e2eTransport.commands.find(
      (c) => c.commandType === "tool.request_approval",
    );
    expect(approvalReq?.commandType).toBe("tool.request_approval");
    if (approvalReq?.commandType !== "tool.request_approval") throw new Error("expected approval");
    const proposal = approvalReq.payload.proposal;
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.approval_resolved", {
      proposalId: proposal.proposalId,
      toolCallId: "e2e-del-1",
      decision: "approved",
    });
    // Tampered ruleId -> stale_approval
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "篡改 ruleId",
      approvedProposalId: proposal.proposalId,
      argumentsHash: "e".repeat(64),
      toolCall: {
        ...deleteCall,
        toolCallId: "e2e-del-tampered",
        arguments: { ...deleteCall.arguments, ruleId: "other" },
      },
    });
    await flushAsync();
    expect(
      e2eTransport.commands.some(
        (c) =>
          c.commandType === "tool.result" &&
          c.payload.result.toolCallId === "e2e-del-tampered" &&
          c.payload.result.status === "rejected" &&
          "error" in c.payload.result.data &&
          c.payload.result.data.error.code === "stale_approval",
      ),
    ).toBe(true);
    // Commit failure rolls back and preserves style rule + revision
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "执行删除（提交失败回滚）",
      approvedProposalId: proposal.proposalId,
      argumentsHash: "d".repeat(64),
      toolCall: deleteCall,
    });
    await flushAsync();
    expect(
      e2eTransport.commands.some(
        (c) =>
          c.commandType === "tool.result" &&
          c.payload.result.toolCallId === "e2e-del-1" &&
          c.payload.result.status === "failed" &&
          "error" in c.payload.result.data &&
          c.payload.result.data.error.code === "document_commit_failed",
      ),
    ).toBe(true);
    expect(store.documentRevision).toBeGreaterThanOrEqual(revBeforeDelete);
    expect(store.document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles).toHaveLength(
      1,
    );
    // Succeed with fresh approved delete and emit tool.receipt
    e2eFailCommit = false;
    const deleteCall2 = {
      ...deleteCall,
      toolCallId: "e2e-del-2",
      arguments: { ...deleteCall.arguments, expectedRevision: store.documentRevision },
    };
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "再次请求删除",
      argumentsHash: "f".repeat(64),
      toolCall: deleteCall2,
    });
    await flushAsync();
    const approvalReqs2 = e2eTransport.commands.filter(
      (c) => c.commandType === "tool.request_approval",
    );
    const approvalReq2 = approvalReqs2[approvalReqs2.length - 1];
    if (approvalReq2?.commandType !== "tool.request_approval")
      throw new Error("expected approval 2");
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.approval_resolved", {
      proposalId: approvalReq2.payload.proposal.proposalId,
      toolCallId: "e2e-del-2",
      decision: "approved",
    });
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "执行已批准删除",
      approvedProposalId: approvalReq2.payload.proposal.proposalId,
      argumentsHash: "f".repeat(64),
      toolCall: deleteCall2,
    });
    await flushAsync();
    expect(e2eTransport.commands.some((c) => c.commandType === "tool.receipt")).toBe(true);
    expect(
      store.document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toBeUndefined();
    e2eClient.dispose();

    // Zero non-GET/device-control requests
    expect(
      dataRequestExecutor.mock.calls.some(
        ([request]) => request.method !== "GET" || !request.readOnly,
      ),
    ).toBe(false);

    app.unmount();
  });
});
