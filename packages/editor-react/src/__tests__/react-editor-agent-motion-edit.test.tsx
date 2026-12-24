import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";
import { createEditorToolExecutor } from "@ek-aiot/2d-editor-agent";
import {
  EditorMode,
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

import { createReactEditorToolPort } from "../agent/editorToolPort";
import { createEditorController } from "../controller/editorController";
import { ReactEditorShell, type ReactEditorAgentConfigInput } from "../ReactEditorShell";

const stageRef = vi.hoisted(() => ({ current: null as StageHandle | null }));

vi.mock("../CanvasHost", () => ({
  CanvasHost: ({
    onStageHandleChange,
  }: {
    onStageHandleChange?: (handle: StageHandle | null) => void;
  }) => {
    if (stageRef.current) onStageHandleChange?.(stageRef.current);
    return <main data-testid="canvas-host" />;
  },
}));
vi.mock("../components/EditorToolbar", () => ({
  EditorToolbar: () => <header data-testid="editor-toolbar" />,
}));
vi.mock("../components/MaterialPanel", () => ({
  MaterialPanel: () => <aside data-testid="material-panel" />,
}));
vi.mock("../components/RightSidebar", () => ({
  RightSidebar: () => <aside data-testid="properties-panel" />,
}));
vi.mock("../components/dataSources/DataSourcesPanel", () => ({
  DataSourcesPanel: () => <div data-testid="data-sources-panel" />,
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
      documentRef: "doc-motion-edit-react",
      conversationId,
      ...(turnId ? { turnId } : {}),
      occurredAt: "2026-12-24T08:00:00.000Z",
      causationId: `cmd-${seq}`,
      correlationId: turnId ?? conversationId,
      payload,
    } as never);
  }
}

async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 25));
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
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

describe("ReactEditorShell Agent single-item motion editing (#70)", () => {
  it("keeps client stable across readOnly toggle, enforces mode guards, matches manual evaluation, and supports Q12/Q16/Q17/delete/undo", async () => {
    const controller = createEditorController({
      initialDocument: buildInitialDocument(),
    });
    controller.setMaterials([pumpMaterial]);
    const dataRequestExecutor = buildDataRequestExecutor();
    const transport = new MotionEditTransport();
    const negotiateSpy = vi.spyOn(transport, "negotiateCapabilities");
    const commitAgentDocument = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const agentConfig: ReactEditorAgentConfigInput = {
      documentRef: "doc-motion-edit-react",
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

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);

    const render = async (mode: EditorMode, readOnly: boolean) => {
      await act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            mode={mode}
            readOnly={readOnly}
            materials={[pumpMaterial]}
            agent={agentConfig}
            dataRequestExecutor={dataRequestExecutor}
          />,
        );
      });
    };

    await render(EditorMode.EDIT, false);
    await flushAsync();
    const conversationId = transport.commands.find(
      (cmd) => cmd.commandType === "conversation.create",
    )?.conversationId;
    if (!conversationId) throw new Error("Expected conversation.create command");
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    // Toggle readOnly: true without recreating AgentClient
    const revBeforeRo = controller.getSnapshot().documentRevision;
    await render(EditorMode.EDIT, true);
    await flushAsync();
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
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
    await act(async () => {
      transport.emit(conversationId, "turn-ro", "tool_call.requested", {
        summary: "只读查询",
        toolCall: {
          toolCallId: "tc-ro-inspect",
          name: "motion.inspect",
          arguments: { targetId: "pump-1" },
        },
      });
    });
    await flushAsync();
    const roInspect = transport.commands.find(
      (cmd) =>
        cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-ro-inspect",
    );
    expect(roInspect?.commandType === "tool.result" && roInspect.payload.result.status).toBe(
      "noop",
    );
    expect(controller.getSnapshot().documentRevision).toBe(revBeforeRo);
    expect(commitAgentDocument).not.toHaveBeenCalled();

    // Non-edit modes hide Agent workspace
    await render(EditorMode.PREVIEW, false);
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    await render(EditorMode.DISPLAY, false);
    await flushAsync();
    expect(host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    await render(EditorMode.EDIT, false);
    await flushAsync();

    // Direct React port contract checks with real device lookup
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
      port: createReactEditorToolPort({
        controller,
        highlight: { show: vi.fn(), clear: vi.fn() },
        canWrite: () => true,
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

    const revBeforeFail = controller.getSnapshot().documentRevision;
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
    expect(controller.getSnapshot().documentRevision).toBe(revBeforeFail);

    const manual = createHeadlessEditor({ initialDocument: controller.exportDocument() });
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
            expectedRevision: controller.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });

    const manualNode = manual.getSnapshot().document.nodes.find((n) => n.id === "pump-1")!;
    const agentNode = controller.getSnapshot().document.nodes.find((n) => n.id === "pump-1")!;
    for (const t of [0, 1.5, 3.0]) {
      expect(
        evaluateRotation(controller.getSnapshot().document.canvas, agentNode, t, true, 40, -1),
      ).toEqual(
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
            expectedRevision: controller.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      controller.getSnapshot().document.nodes.find((n) => n.id === "pump-1")!.motion?.rotation?.rpm,
    ).toBe(45);
    expect(
      controller.getSnapshot().document.nodes.find((n) => n.id === "pump-1")!.motion?.rotation
        ?.directionInput,
    ).toBeUndefined();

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
            expectedRevision: controller.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-edit" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      evaluateStyleRules(
        controller.getSnapshot().document.nodes.find((n) => n.id === "indicator-1")!.motion!
          .styles!,
        { fault: true },
      ).style.fill,
    ).toBe("#dc2626");

    controller.actions.execute(saveMotionEntry("pump-1", "共享泵模板", "template"));
    const tpl = controller.getSnapshot().document.canvas.motion!.library![0]!;
    expect(
      executor.execute(
        {
          toolCallId: "apply-tpl",
          name: "motion.preset.apply",
          arguments: {
            targetId: "pump-2",
            source: { kind: "library", entryId: tpl.id },
            expectedRevision: controller.getSnapshot().documentRevision,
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
            expectedRevision: controller.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-tpl" },
      ),
    ).toMatchObject({ status: "changed", data: { templateRef: null } });

    expect(
      executor.execute(
        {
          toolCallId: "del-style",
          name: "motion.rule.delete",
          arguments: {
            targetId: "indicator-1",
            ruleKind: "styles",
            ruleId: "fault-red",
            expectedRevision: controller.getSnapshot().documentRevision,
            fencingToken: 1,
          },
        },
        { batchId: "batch-delete" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      controller.getSnapshot().document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toBeUndefined();
    expect(executor.canUndoBatch?.("batch-delete")).toBe(true);
    expect(executor.undoBatch?.("batch-delete")).toBe(true);
    expect(
      controller.getSnapshot().document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toHaveLength(1);

    // End-to-end AgentClient over real React EditorToolPort: confirmation gate, stale approval, commit failure rollback, and receipt
    const { createAgentClient } = await import("@ek-aiot/2d-editor-agent");
    const e2eTransport = new MotionEditTransport();
    let e2eFailCommit = true;
    const e2eCommit = vi.fn(async (req: { afterRevision: number }) => {
      if (e2eFailCommit) throw new Error("Simulated host commit error");
      return { commitId: `e2e-commit-${req.afterRevision}`, revision: req.afterRevision };
    });
    const e2eClient = createAgentClient({
      config: {
        documentRef: "doc-motion-edit-react",
        transport: e2eTransport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument: e2eCommit },
        onDiagnostic: vi.fn(),
      },
      ownerId: "e2e-react-owner",
      toolPort: executor,
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await e2eClient.start();
    e2eTransport.emit("conv-e2e", undefined, "conversation.created", { title: "e2e" });
    e2eTransport.emit("conv-e2e", undefined, "conversation.selected", {});
    e2eTransport.emit("conv-e2e", undefined, "write_lease.acquired", {
      ownerId: "e2e-react-owner",
      fencingToken: 12,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });
    const revBeforeDelete = controller.getSnapshot().documentRevision;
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
    expect(controller.getSnapshot().documentRevision).toBeGreaterThanOrEqual(revBeforeDelete);
    expect(
      controller.getSnapshot().document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toHaveLength(1);
    e2eFailCommit = false;
    const deleteCall2 = {
      ...deleteCall,
      toolCallId: "e2e-del-2",
      arguments: {
        ...deleteCall.arguments,
        expectedRevision: controller.getSnapshot().documentRevision,
      },
    };
    e2eTransport.emit("conv-e2e", "turn-e2e", "tool_call.requested", {
      summary: "再次请求删除",
      argumentsHash: "f".repeat(64),
      toolCall: deleteCall2,
    });
    await flushAsync();
    const approvalReq2 = e2eTransport.commands
      .filter((c) => c.commandType === "tool.request_approval")
      .at(-1);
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
      controller.getSnapshot().document.nodes.find((n) => n.id === "indicator-1")!.motion?.styles,
    ).toBeUndefined();
    e2eClient.dispose();

    expect(
      dataRequestExecutor.mock.calls.some(
        ([request]) => request.method !== "GET" || !request.readOnly,
      ),
    ).toBe(false);

    await act(async () => root.unmount());
  });
});
