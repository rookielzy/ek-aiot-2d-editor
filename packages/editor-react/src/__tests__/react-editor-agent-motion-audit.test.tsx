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
import {
  createHeadlessEditor,
  inspectSvg,
  type DataRequestExecutor,
  type MaterialItem,
  type MotionMetrics,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

const SVG_DATA_PREFIX = "data:image/svg+xml;charset=utf-8,";

const stageRef = vi.hoisted(() => ({ current: null as StageHandle | null }));

vi.mock("../CanvasHost", () => ({
  CanvasHost: (props: { onStageHandleChange?: (handle: StageHandle | null) => void }) => {
    props.onStageHandleChange?.(stageRef.current);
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

import { createAgentClient, createEditorToolExecutor } from "@ek-aiot/2d-editor-agent";
import { ReactEditorShell } from "../ReactEditorShell";
import { createReactEditorToolPort } from "../agent/editorToolPort";
import { createEditorController } from "../controller/editorController";

const capabilities: AgentCapabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

const cleanPumpSvg = inspectSvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80"/></svg>',
).preview;

const materials: MaterialItem[] = [
  {
    type: "pump",
    name: "循环泵",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 80, height: 80, renderType: "svg", src: cleanPumpSvg },
    impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
  },
  {
    type: "unsafe-svg",
    name: "危险SVG",
    category: "hvac",
    thumbnail: "",
    defaultVisual: {
      width: 80,
      height: 80,
      renderType: "svg",
      src: `${SVG_DATA_PREFIX}${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`,
    },
  },
];

function createAuditScenarioDocument() {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.canvas.motion = { purpose: "monitoring", library: [] };
  doc.canvas.underlay = {
    kind: "pdf",
    src: "https://user:SECRET_UNDERLAY_73@example.com/plan.pdf?token=TOKEN_73",
    page: 1,
    pageSize: { width: 100, height: 100 },
    width: 100,
    height: 100,
    opacity: 1,
    visible: true,
  };
  doc.dataSources.connections["conn-1"] = {
    id: "conn-1",
    name: "冷站连接",
    baseUrl: "https://internal.example.local",
    timeoutMs: 5000,
    auth: { kind: "bearer", credentialRef: "SECRET_CREDENTIAL_REF_73" },
    headers: { "X-Secret": "HEADER_SECRET_73" },
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  const baseVisual = {
    x: 100,
    y: 120,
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
  };
  doc.nodes = [
    {
      id: "rect-1",
      type: "rect",
      name: "状态指示块",
      visual: { ...baseVisual, zIndex: 1 },
      businessData: { dataBindings: [] },
      motion: {
        rotation: { enabled: true, rpm: 15, pivotX: 50, pivotY: 50, direction: "clockwise" },
        styles: [
          {
            id: "hot-amber",
            name: "高温橙",
            enabled: true,
            priority: 80,
            propertyId: "temp",
            min: 70,
            max: 150,
            fill: "#f59e0b",
          },
          {
            id: "fault-red",
            name: "故障红",
            enabled: true,
            priority: 100,
            propertyId: "temp",
            min: 80,
            max: 150,
            fill: "#ef4444",
          },
        ],
      },
    },
    {
      id: "pump-1",
      type: "pump",
      name: "循环泵A",
      visual: { ...baseVisual, x: 240, zIndex: 2 },
      businessData: { dataBindings: [] },
      motion: {
        rotation: {
          enabled: true,
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          direction: "clockwise",
          target: { kind: "impeller", partId: "missing-impeller", version: "1" },
          feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
          parameter: {
            target: "rpm",
            source: "linear",
            propertyId: "missing_rpm",
            inputStart: 0,
            inputEnd: 1500,
            outputStart: 0,
            outputEnd: 60,
            followMs: 200,
          },
          fallback: { feedback: { expired: "hold" } },
        },
        emphasis: {
          kind: "blink",
          mode: "visibility",
          color: "#ff9900",
          frequency: 1,
          count: 3,
          enabled: true,
        },
      },
    },
    {
      id: "node-unsafe",
      type: "unsafe-svg",
      name: "危险设备",
      visual: { ...baseVisual, x: 380, zIndex: 3 },
      businessData: { dataBindings: [] },
    },
    {
      id: "node-missing",
      type: "missing_mat",
      name: "缺物料设备",
      visual: { ...baseVisual, x: 520, zIndex: 4 },
      businessData: { dataBindings: [] },
    },
  ];
  doc.dataSources.bindings["rect-1"] = {
    nodeId: "rect-1",
    connectionId: "conn-1",
    deviceId: "dev-1",
  };
  doc.dataSources.bindings["pump-1"] = {
    nodeId: "pump-1",
    connectionId: "conn-1",
    deviceId: "dev-1",
  };
  return doc;
}

class MotionAuditTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  private subscriber?: AgentEventSubscriber;
  private sequence = 0;

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  subscribe(_request: unknown, subscriber: AgentEventSubscriber) {
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return { unsubscribe: () => {} };
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.create") {
      this.emit(command.conversationId, undefined, "conversation.created", { title: "审计会话" });
      this.emit(command.conversationId, undefined, "conversation.selected", {});
      return { status: "accepted", conversationId: command.conversationId };
    }
    if (command.commandType === "write_lease.acquire") {
      this.emit(command.conversationId, undefined, "write_lease.acquired", {
        ownerId: command.payload.ownerId,
        fencingToken: 7,
        renewedAt: "2026-12-24T08:00:00.000Z",
        expiresAt: "2026-12-24T09:00:00.000Z",
      });
      return { status: "accepted", outcome: "accepted" };
    }
    if (command.commandType === "tool.result" || command.commandType === "tool.receipt") {
      return { status: "accepted", turnId: command.payload.turnId };
    }
    return { status: "accepted" };
  }

  emit(conversationId: string, turnId: string | undefined, eventType: string, payload: object) {
    const seq = ++this.sequence;
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `evt-${seq}`,
      cursor: String(seq),
      eventType,
      documentRef: "doc-audit-react",
      conversationId,
      ...(turnId ? { turnId } : {}),
      occurredAt: "2026-12-24T08:00:00.000Z",
      causationId: `cmd-${seq}`,
      correlationId: turnId ?? conversationId,
      payload,
    } as never);
  }
}

async function flushAsync() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  stageRef.current = null;
});

describe("ReactEditorShell Agent project risk audit (#73)", () => {
  it("audits risks with estimated vs measured frame time, keeps client stable across canReadMotionValue toggle, stays read-only, and repairs via controlled write tool", async () => {
    const doc = createAuditScenarioDocument();
    let metrics: MotionMetrics = {
      level: "high",
      reason: null,
      activeCount: 4,
      frameIntervalMs: null,
      updateLatencyMs: null,
      degradations: 0,
    };

    stageRef.current = {
      setConnectionPortEditTarget: vi.fn(),
      setAgentHighlights: vi.fn(),
      clearAgentHighlights: vi.fn(),
      setConnectionPortClarification: vi.fn(),
      setMotionSources: vi.fn(),
      inspectMotion: () => undefined,
      getMotionMetrics: () => metrics,
    } as unknown as StageHandle;

    const transport = new MotionAuditTransport();
    const negotiateSpy = vi.spyOn(transport, "negotiateCapabilities");
    const commitAgentDocument = vi.fn(async () => ({ commitId: "commit-73", revision: 1 }));
    const dataRequestExecutor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      headers: {},
      body: "[]",
    }));
    const agentConfig = {
      documentRef: "doc-audit-react",
      transport,
      serverCapabilities: capabilities,
      documentCommitAdapter: { commitAgentDocument },
      onDiagnostic: vi.fn(),
    };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { materials },
    });
    const initialRevision = controller.getSnapshot().documentRevision;

    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const render = (opts: {
      readOnly: boolean;
      canReadMotionValue: (nodeId: string, propertyId: string) => boolean;
    }) =>
      act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            readOnly={opts.readOnly}
            materials={materials}
            agent={agentConfig}
            dataRequestExecutor={dataRequestExecutor}
            canReadMotionValue={opts.canReadMotionValue}
          />,
        );
      });

    await render({ readOnly: true, canReadMotionValue: () => false });
    await flushAsync();

    const conversationId = transport.commands.find(
      (cmd) => cmd.commandType === "conversation.create",
    )?.conversationId;
    expect(conversationId).toBeTruthy();
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    // 1. Unmeasured estimate in readOnly mode
    await act(async () => {
      transport.emit(conversationId!, "turn-est", "turn.started", { status: "running" });
      transport.emit(conversationId!, "turn-est", "tool_call.requested", {
        summary: "检查工程风险",
        toolCall: { toolCallId: "tc-audit-est", name: "motion.audit", arguments: {} },
      });
    });
    await flushAsync();

    const estCmd = transport.commands.find(
      (cmd) =>
        cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-audit-est",
    );
    expect(estCmd?.commandType === "tool.result" && estCmd.payload.result).toMatchObject({
      name: "motion.audit",
      status: "noop",
      data: {
        documentRevision: initialRevision,
        publishCheck: { policyModified: false, canPublish: false },
        projectPackage: { readyForExport: false },
        performance: {
          evidenceBasis: "estimated",
          isEstimate: true,
          hasMeasuredFrameTime: false,
          complianceStatus: "unverified_estimate",
        },
        privacy: { credentialsIncluded: false, rawValuesRedacted: true },
        readOnlyAudit: {
          mutatedDocument: false,
          modifiedPublishPolicy: false,
          repairRequiresWriteTool: true,
        },
      },
    });
    const estSerialized = JSON.stringify(estCmd);
    expect(estSerialized).toContain("conflict");
    expect(estSerialized).toContain("static_alternative");
    expect(estSerialized).toContain("unsafe_svg_resource");
    expect(estSerialized).toContain("unsafe_underlay_src");
    expect(estSerialized).toContain("missing_material_resource");
    expect(estSerialized).toContain("missing_motion_part");
    expect(estSerialized).not.toContain("SECRET_UNDERLAY_73");
    expect(estSerialized).not.toContain("TOKEN_73");
    expect(estSerialized).not.toContain("SECRET_CREDENTIAL_REF_73");
    expect(estSerialized).not.toContain("HEADER_SECRET_73");
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(transport.commands.some((cmd) => cmd.commandType.startsWith("write_lease."))).toBe(
      false,
    );
    expect(controller.getSnapshot().documentRevision).toBe(initialRevision);

    // 2. Toggle canReadMotionValue and switch to measured slow metrics WITHOUT recreating AgentClient
    metrics = {
      level: "performance",
      reason: "slow",
      activeCount: 12,
      frameIntervalMs: 44.2,
      updateLatencyMs: 128,
      degradations: 2,
    };
    await render({ readOnly: true, canReadMotionValue: () => true });
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      transport.emit(conversationId!, "turn-meas", "turn.started", { status: "running" });
      transport.emit(conversationId!, "turn-meas", "tool_call.requested", {
        summary: "复查性能风险",
        toolCall: { toolCallId: "tc-audit-meas", name: "motion.audit", arguments: {} },
      });
    });
    await flushAsync();

    const measCmd = transport.commands.find(
      (cmd) =>
        cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-audit-meas",
    );
    expect(measCmd?.commandType === "tool.result" && measCmd.payload.result).toMatchObject({
      name: "motion.audit",
      status: "noop",
      data: {
        performance: {
          evidenceBasis: "measured",
          isEstimate: false,
          hasMeasuredFrameTime: true,
          complianceStatus: "risk_detected",
          measuredMetrics: metrics,
        },
      },
    });
    expect(JSON.stringify(measCmd)).toContain("44.2");
    expect(JSON.stringify(measCmd)).toContain("128");
    expect(controller.getSnapshot().documentRevision).toBe(initialRevision);
    expect(commitAgentDocument).not.toHaveBeenCalled();

    // 3. User-requested repair in editable mode goes through controlled write tool with lease, commit, and batch undo
    await render({ readOnly: false, canReadMotionValue: () => true });
    expect(negotiateSpy).toHaveBeenCalledTimes(1);
    const repairTransport = new MotionAuditTransport();
    const repairCommit = vi.fn(async () => ({
      commitId: "commit-repair",
      revision: initialRevision + 1,
    }));
    const repairExecutor = createEditorToolExecutor({
      port: createReactEditorToolPort({
        controller,
        highlight: { show: vi.fn(), clear: vi.fn() },
        canWrite: () => true,
        motion: {
          getMotionMetrics: () => metrics,
          lookupDevice: () => ({
            deviceId: "dev-1",
            runningStatus: 42,
            runningStatusEnum: [
              { value: 42, desc: "运行" },
              { value: 17, desc: "停机" },
            ],
            data: [],
          }),
        },
      }),
    });
    const repairClient = createAgentClient({
      config: {
        documentRef: "doc-audit-react",
        transport: repairTransport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument: repairCommit },
        onDiagnostic: vi.fn(),
      },
      ownerId: "e2e-react-audit-owner",
      toolPort: repairExecutor,
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await repairClient.start();
    repairTransport.emit("conv-repair", undefined, "conversation.created", { title: "修复会话" });
    repairTransport.emit("conv-repair", undefined, "conversation.selected", {});
    repairTransport.emit("conv-repair", undefined, "write_lease.acquired", {
      ownerId: "e2e-react-audit-owner",
      fencingToken: 7,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });
    repairTransport.emit("conv-repair", "turn-repair", "turn.started", { status: "running" });
    repairTransport.emit("conv-repair", "turn-repair", "tool_call.requested", {
      summary: "补充静态替代文字提示",
      argumentsHash: "4".repeat(64),
      toolCall: {
        toolCallId: "tc-repair-style",
        name: "motion.style.upsert",
        arguments: {
          targetId: "rect-1",
          rule: {
            id: "static-label",
            name: "运行指示",
            enabled: true,
            priority: 120,
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            propertyId: "runningStatus",
            equals: 42,
            fill: "#22c55e",
          },
          expectedRevision: initialRevision,
          fencingToken: 7,
        },
      },
    });
    await vi.waitFor(() =>
      expect(
        repairTransport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.receipt" &&
            cmd.payload.receipt.toolCallId === "tc-repair-style" &&
            cmd.payload.receipt.result.status === "changed",
        ),
      ).toBe(true),
    );
    expect(repairCommit).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().documentRevision).toBe(initialRevision + 1);
    const repairReceipt = repairTransport.commands.find(
      (cmd) => cmd.commandType === "tool.receipt",
    );
    expect(repairReceipt?.commandType).toBe("tool.receipt");
    if (repairReceipt?.commandType === "tool.receipt") {
      expect(repairExecutor.canUndoBatch?.(repairReceipt.payload.receipt.batchId)).toBe(true);
      expect(repairExecutor.undoBatch?.(repairReceipt.payload.receipt.batchId)).toBe(true);
    }
    repairClient.dispose();

    await act(async () => root.unmount());
  });
});
