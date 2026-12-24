import { act } from "react";
import { createRoot } from "react-dom/client";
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
  EditorMode,
  MaterialCategory,
  createHeadlessEditor,
  createScenarioPlayer,
  createSequenceGroupCommand,
  createSetSequenceStepCommand,
  createStage,
  parseEditorDocumentJson,
  planSequence,
  projectScenarioInputs,
  type DataDeviceRealtimeItem,
  type DataRequestExecutor,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import Konva from "konva";

import { ReactEditorShell, type ReactEditorAgentConfigInput } from "../ReactEditorShell";
import { createReactEditorToolPort } from "../agent/editorToolPort";
import { createEditorController } from "../controller/editorController";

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

vi.mock("../CanvasHost", () => ({
  CanvasHost: ({
    onStageHandleChange,
  }: {
    onStageHandleChange?: (handle: TestStageStub | null) => void;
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
  category: MaterialCategory.HVAC,
  thumbnail: "",
  defaultVisual: { width: 100, height: 60, renderType: "image" },
  impeller: { partId: "shaft", version: "2", pivotX: 30, pivotY: 40, radius: 12 },
};

const valveMaterial: MaterialItem = {
  type: "valve",
  name: "电动阀",
  category: MaterialCategory.HVAC,
  thumbnail: "",
  defaultVisual: { width: 100, height: 60, renderType: "image" },
  valveHandle: { partId: "handle", version: "1", pivotX: 50, pivotY: 25, radius: 20 },
};

const materials = [pumpMaterial, valveMaterial];

class MotionScenarioTransport implements AgentTransport {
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
        title: "演示编排会话",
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
      documentRef: "doc-motion-scenario-react",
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

async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 25));
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
}

function makeBaseNode(id: string, type: string, name: string, x: number): NodeInstance {
  return {
    id,
    type,
    name,
    visual: {
      x,
      y: 100,
      width: 100,
      height: 60,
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

function buildScenarioDoc(): EditorDocument {
  const editor = createHeadlessEditor();
  const doc = editor.exportDocument();
  doc.canvas.motion = { purpose: "training" };
  doc.dataSources.connections["station"] = {
    id: "station",
    name: "演示接口",
    baseUrl: "https://station.example.local/api",
    timeoutMs: 5000,
    auth: { kind: "bearer", credentialRef: "SECRET_REF_72_REACT" },
    headers: {},
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
  const pump = makeBaseNode("device", "pump", "循环泵", 10);
  pump.businessData.dataBindings = [
    {
      id: "b-t",
      propertyId: "t",
      propertyName: "运行",
      format: { unit: "", precision: 0 },
      relativeVisual: {
        x: 5,
        y: -20,
        fontSize: 12,
        fill: "#000000",
        align: "left",
        fontFamily: "Arial",
        visible: true,
      },
    },
  ];
  pump.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 50,
      pivotY: 25,
      target: { kind: "impeller", partId: "shaft", version: "2" },
      feedback: { propertyId: "t", running: 1 },
    },
  };
  const pipe = makeBaseNode("measured", "pipe_path", "主管道", 140);
  pipe.geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: true,
    flowEnabled: true,
    flowSpeedMode: "value",
    flowSpeed: 100,
    flowActiveValues: [1],
    flowReverseValues: [2],
    flowBinding: { connectionId: "station", deviceId: "pump", propertyId: "state" },
    flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
  };
  const valve = makeBaseNode("valve", "valve", "电动阀", 280);
  valve.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 0,
      pivotX: 50,
      pivotY: 25,
      target: { kind: "valve", mode: "percent", partId: "handle", version: "1" },
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 0,
      },
    },
  };
  const extra = makeBaseNode("tank", "pump", "备用泵", 420);
  doc.nodes.push(pump, pipe, valve, extra);
  doc.dataSources.bindings = {
    device: { nodeId: "device", connectionId: "station", deviceId: "pump" },
    valve: { nodeId: "valve", connectionId: "station", deviceId: "valve" },
    tank: { nodeId: "tank", connectionId: "station", deviceId: "pump" },
  };
  return doc;
}

const deviceMap = new Map<string, DataDeviceRealtimeItem>([
  [
    "station:pump",
    {
      deviceId: "pump",
      runningStatus: 99999,
      runningStatusEnum: [{ value: 1, desc: "运行" }],
      data: [
        { key: "t", desc: "运行反馈", value: 99999, valueType: "number" },
        {
          key: "state",
          desc: "流向",
          value: 99999,
          valueType: "number",
          valueEnum: [
            { value: 0, desc: "停" },
            { value: 1, desc: "正" },
          ],
        },
        { key: "speed", desc: "流速", value: 99999, valueType: "number" },
      ],
    },
  ],
  [
    "station:valve",
    {
      deviceId: "valve",
      runningStatus: 99999,
      runningStatusEnum: [{ value: 1, desc: "开" }],
      data: [{ key: "opening", desc: "开度", value: 99999, valueType: "number" }],
    },
  ],
]);

function stubCanvas() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      new Proxy(
        {
          canvas: { width: 800, height: 600 },
          measureText: (text: string) => ({ width: text.length * 6 }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createPattern: () => ({}),
          getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        },
        {
          get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : () => {}),
        },
      ) as unknown as CanvasRenderingContext2D,
  );
}

function manualFrames() {
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    pending.set(++id, cb);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
    pending.delete(handle);
  });
  return {
    pending,
    frame(t: number) {
      const cbs = [...pending.values()];
      pending.clear();
      for (const cb of cbs) cb(t);
    },
  };
}

function pipeOverlay(stage: Konva.Stage, id: string): Konva.Line {
  return stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Line>("Line")!;
}

const demoSteps = [
  {
    targetId: "device",
    duration: 800,
    groups: ["process", "pump-line"],
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "t",
        kind: "number" as const,
        value: 1,
      },
    ],
  },
  {
    targetId: "measured",
    duration: 500,
    after: "device",
    relation: "start" as const,
    delay: 500,
    groups: ["process", "pump-line"],
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "state",
        kind: "enum" as const,
        value: 1,
      },
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "speed",
        kind: "number" as const,
        value: 0,
        keyframes: [{ at: 500, value: 40, easing: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
      },
    ],
  },
  {
    targetId: "valve",
    duration: 800,
    after: "measured",
    relation: "finish" as const,
    inputs: [
      {
        connectionId: "station",
        deviceId: "valve",
        propertyId: "opening",
        kind: "number" as const,
        value: 80,
      },
    ],
  },
];

const faultFrames = [
  {
    at: 0,
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "t",
        kind: "number" as const,
        value: 1,
      },
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "speed",
        kind: "number" as const,
        value: 40,
      },
    ],
  },
  {
    at: 1000,
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "t",
        kind: "offline" as const,
        value: null,
      },
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "speed",
        kind: "expired" as const,
        value: null,
      },
    ],
  },
  {
    at: 2500,
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "t",
        kind: "number" as const,
        value: 1,
      },
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "speed",
        kind: "number" as const,
        value: 60,
      },
    ],
  },
];

afterEach(() => {
  document.body.innerHTML = "";
  stageRef.current = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("React ReactEditorShell Agent replayable demo sequences & scenarios (#72)", () => {
  it("validates preflight checks, runs approval/receipt/fixed-clock parity/edit/undo, and enforces read-only & mode guards without recreating AgentClient", async () => {
    const controller = createEditorController({ initialDocument: buildScenarioDoc() });
    controller.setMaterials(materials);
    const baselineDoc = controller.exportDocument();

    const dataRequestExecutor = vi.fn<DataRequestExecutor>(async (req) => {
      const records = [...deviceMap.values()];
      const body = req.url.includes("/devices")
        ? { code: 0, data: records.map((r) => ({ deviceId: r.deviceId, deviceName: r.deviceId })) }
        : { code: 0, data: records };
      return {
        status: 200,
        contentType: "application/json",
        headers: {},
        body: JSON.stringify(body),
      };
    });

    const shellTransport = new MotionScenarioTransport();
    const negotiateSpy = vi.spyOn(shellTransport, "negotiateCapabilities");
    const shellCommit = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const agentConfig: ReactEditorAgentConfigInput = {
      documentRef: "doc-motion-scenario-react",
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

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const renderShell = async (mode: EditorMode, readOnly: boolean) => {
      await act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            mode={mode}
            readOnly={readOnly}
            materials={materials}
            agent={agentConfig}
            dataRequestExecutor={dataRequestExecutor}
          />,
        );
      });
      await flushAsync();
    };

    await renderShell(EditorMode.EDIT, false);
    const shellConvId = shellTransport.commands.find(
      (c) => c.commandType === "conversation.create",
    )?.conversationId;
    if (!shellConvId) throw new Error("Expected conversation.create");
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    // Toggle readOnly -> must NOT recreate AgentClient
    await renderShell(EditorMode.EDIT, true);
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    // Preview in edit + readOnly works and reports explicit simulationMarker + errors
    shellTransport.emit(shellConvId, "turn-ro", "turn.started", { status: "running" });
    shellTransport.emit(shellConvId, "turn-ro", "tool_call.requested", {
      summary: "预检循环与缺失目标",
      argumentsHash: "a".repeat(64),
      toolCall: {
        toolCallId: "tc-prev-bad",
        name: "motion.scenario.preview",
        arguments: {
          plan: {
            kind: "sequence",
            steps: [
              {
                targetId: "device",
                duration: 500,
                after: "valve",
                relation: "finish",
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
              {
                targetId: "valve",
                duration: 500,
                after: "device",
                relation: "finish",
                inputs: [
                  {
                    connectionId: "station",
                    deviceId: "valve",
                    propertyId: "opening",
                    kind: "number",
                    value: 50,
                  },
                ],
              },
              {
                targetId: "ghost",
                duration: 500,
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
          },
        },
      },
    });
    await flushAsync();
    const badResult = shellTransport.commands.find(
      (c) => c.commandType === "tool.result" && c.payload.result.toolCallId === "tc-prev-bad",
    );
    expect(badResult?.commandType === "tool.result" && badResult.payload.result.data).toMatchObject(
      {
        valid: false,
        simulationMarker: {
          isSimulated: true,
          source: "artificial_inputs",
          liveSnapshotIncluded: false,
          deviceControlAllowed: false,
        },
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "dependency_cycle", cyclePath: expect.any(Array) }),
          expect.objectContaining({ code: "missing_target", targetId: "ghost" }),
        ]),
      },
    );

    // Writes are rejected in read-only mode
    shellTransport.emit(shellConvId, "turn-ro", "write_lease.acquired", {
      ownerId: "react-owner",
      fencingToken: 1,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });
    const rev0 = controller.getSnapshot().documentRevision;
    shellTransport.emit(shellConvId, "turn-ro", "tool_call.requested", {
      summary: "只读下尝试写入序列",
      argumentsHash: "b".repeat(64),
      toolCall: {
        toolCallId: "tc-ro-seq",
        name: "motion.sequence.apply",
        arguments: { steps: demoSteps, expectedRevision: rev0, fencingToken: 1 },
      },
    });
    shellTransport.emit(shellConvId, "turn-ro", "tool_call.requested", {
      summary: "只读下尝试保存场景",
      argumentsHash: "c".repeat(64),
      toolCall: {
        toolCallId: "tc-ro-scn",
        name: "motion.scenario.save",
        arguments: {
          name: "故障恢复",
          frames: faultFrames,
          expectedRevision: rev0,
          fencingToken: 1,
        },
      },
    });
    await flushAsync();
    for (const id of ["tc-ro-seq", "tc-ro-scn"]) {
      expect(
        shellTransport.commands.some(
          (c) =>
            c.commandType === "tool.result" &&
            c.payload.result.toolCallId === id &&
            c.payload.result.status === "rejected" &&
            "error" in c.payload.result.data &&
            c.payload.result.data.error.code === "read_only_mode",
        ),
      ).toBe(true);
    }

    // Preview / Display modes hide Agent workspace
    await renderShell(EditorMode.PREVIEW, false);
    expect(host.querySelector('[data-testid="agent-workspace"]')).toBeNull();
    await renderShell(EditorMode.DISPLAY, false);
    expect(host.querySelector('[data-testid="agent-workspace"]')).toBeNull();
    await act(async () => root.unmount());

    // Direct React EditorToolPort + AgentClient for approval, commit, fixed-clock parity, fault scenario, and batch undo
    const transport = new MotionScenarioTransport();
    const commitAdapter = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    const executor = createEditorToolExecutor({
      port: createReactEditorToolPort({
        controller,
        highlight: { show: vi.fn(), clear: vi.fn() },
        canWrite: () => true,
        motion: {
          lookupDevice: (c, d) => deviceMap.get(`${c}:${d}`) ?? null,
        },
      }),
    });
    const client = createAgentClient({
      config: {
        documentRef: "doc-motion-scenario-react",
        transport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument: commitAdapter },
        onDiagnostic: vi.fn(),
      },
      toolPort: executor,
      ownerId: "react-scenario-owner",
      clock: () => new Date("2026-12-24T08:00:00.000Z"),
    });
    await client.start();
    const convId = transport.commands.find(
      (c) => c.commandType === "conversation.create",
    )!.conversationId;
    transport.emit(convId, undefined, "write_lease.acquired", {
      ownerId: "react-scenario-owner",
      fencingToken: 3,
      renewedAt: "2026-12-24T08:00:00.000Z",
      expiresAt: "2026-12-24T09:00:00.000Z",
    });

    // 3/4 >= 25% triggers ActionProposal; reject blocks write
    const seqCall = {
      toolCallId: "tc-seq-apply",
      name: "motion.sequence.apply",
      arguments: {
        steps: demoSteps,
        expectedRevision: controller.getSnapshot().documentRevision,
        fencingToken: 3,
      },
    } as const;
    transport.emit(convId, "turn-seq", "turn.started", { status: "running" });
    transport.emit(convId, "turn-seq", "tool_call.requested", {
      summary: "生成泵管阀演示序列",
      argumentsHash: "d".repeat(64),
      toolCall: seqCall,
    });
    await flushAsync();
    expect(client.getSnapshot().pendingApproval).toBeDefined();
    await client.rejectActionProposal();
    expect(controller.exportDocument()).toEqual(baselineDoc);

    // Re-request & approve -> tool.receipt emitted
    transport.emit(convId, "turn-seq-ok", "turn.started", { status: "running" });
    transport.emit(convId, "turn-seq-ok", "tool_call.requested", {
      summary: "确认后应用泵管阀演示",
      argumentsHash: "d".repeat(64),
      toolCall: seqCall,
    });
    await flushAsync();
    const seqProposalId = client.getSnapshot().pendingApproval!.proposal.proposalId;
    transport.emit(convId, "turn-seq-ok", "tool_call.approval_resolved", {
      proposalId: seqProposalId,
      toolCallId: seqCall.toolCallId,
      decision: "approved",
    });
    transport.emit(convId, "turn-seq-ok", "tool_call.requested", {
      summary: "已批准",
      approvedProposalId: seqProposalId,
      argumentsHash: "d".repeat(64),
      toolCall: seqCall,
    });
    await flushAsync();
    const seqReceipt = transport.commands.find(
      (c) => c.commandType === "tool.receipt" && c.payload.receipt.toolCallId === "tc-seq-apply",
    );
    expect(seqReceipt).toBeDefined();
    expect(JSON.stringify(controller.exportDocument())).not.toContain("99999");

    // Fixed-clock Stage parity vs manually constructed sequence
    const agentDoc = controller.exportDocument();
    const manualDoc = structuredClone(baselineDoc);
    manualDoc.nodes[0]!.sequence = {
      duration: 800,
      groups: ["process", "pump-line"],
      inputs: [
        { connectionId: "station", deviceId: "pump", propertyId: "t", kind: "number", value: 1 },
      ],
    };
    manualDoc.nodes[1]!.sequence = {
      duration: 500,
      after: "device",
      relation: "start",
      delay: 500,
      groups: ["process", "pump-line"],
      inputs: [
        { connectionId: "station", deviceId: "pump", propertyId: "state", kind: "enum", value: 1 },
        {
          connectionId: "station",
          deviceId: "pump",
          propertyId: "speed",
          kind: "number",
          value: 0,
          keyframes: [{ at: 500, value: 40, easing: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
        },
      ],
    };
    manualDoc.nodes[2]!.sequence = {
      duration: 800,
      after: "measured",
      relation: "finish",
      inputs: [
        {
          connectionId: "station",
          deviceId: "valve",
          propertyId: "opening",
          kind: "number",
          value: 80,
        },
      ],
    };
    expect([...planSequence(agentDoc).starts!]).toEqual([...planSequence(manualDoc).starts!]);

    stubCanvas();
    const { frame } = manualFrames();
    const sampleStage = (doc: EditorDocument) => {
      const container = document.createElement("div");
      document.body.append(container);
      const handle = createStage(container, {
        onSelectionChange: vi.fn(),
        onNodesVisualPatch: vi.fn(),
        resolveMaterialByType: (type) => materials.find((m) => m.type === type) ?? null,
      });
      const player = createScenarioPlayer(
        () => handle,
        () => {},
      );
      try {
        handle.setNodes(doc.nodes);
        player.playSequence(doc);
        return [0, 499, 500, 600, 1000].map((t) => {
          frame(t);
          const lever = handle.stage.findOne(".valve-handle")!;
          return {
            t,
            impeller: handle.stage.findOne(".pump-impeller")!.rotation(),
            dash: pipeOverlay(handle.stage, "measured").dashOffset(),
            valveVis: lever.visible(),
            valveRot: lever.rotation(),
          };
        });
      } finally {
        player.close();
        handle.destroy();
        container.remove();
      }
    };
    const agentSamples = sampleStage(agentDoc);
    const manualSamples = sampleStage(manualDoc);
    agentSamples.forEach((row, i) => {
      expect(row.impeller).toBeCloseTo(manualSamples[i]!.impeller, 4);
      expect(row.dash).toBeCloseTo(manualSamples[i]!.dash, 4);
      expect(row.valveVis).toBe(manualSamples[i]!.valveVis);
      expect(row.valveRot).toBeCloseTo(manualSamples[i]!.valveRot, 4);
    });

    // Editable & JSON round-trip & batch undo restores baseline
    expect(parseEditorDocumentJson(JSON.stringify(agentDoc)).ok).toBe(true);
    const editableCopy = createHeadlessEditor({ initialDocument: agentDoc });
    editableCopy.execute(createSequenceGroupCommand({ ungroup: "process" }));
    expect(editableCopy.exportDocument().nodes[0]!.sequence?.groups).toEqual(["pump-line"]);
    editableCopy.undo();
    editableCopy.execute(
      createSetSequenceStepCommand("device", { ...agentDoc.nodes[0]!.sequence!, duration: 1000 }),
    );
    expect(editableCopy.exportDocument().nodes[0]!.sequence?.duration).toBe(1000);
    editableCopy.undo();
    if (seqReceipt?.commandType === "tool.receipt") {
      expect(controller.actions.canUndoBatch(seqReceipt.payload.receipt.batchId)).toBe(true);
      expect(controller.actions.undoBatch(seqReceipt.payload.receipt.batchId).status).toBe(
        "changed",
      );
    }
    expect(controller.exportDocument()).toEqual(baselineDoc);

    // Fault-recovery simulation scenario: no live snapshots, deterministic scrub, overwrite requires approval
    transport.emit(convId, "turn-scn", "turn.started", { status: "running" });
    transport.emit(convId, "turn-scn", "tool_call.requested", {
      summary: "保存故障恢复场景",
      argumentsHash: "e".repeat(64),
      toolCall: {
        toolCallId: "tc-scn-save",
        name: "motion.scenario.save",
        arguments: {
          name: "故障恢复",
          frames: faultFrames,
          expectedRevision: controller.getSnapshot().documentRevision,
          fencingToken: 3,
        },
      },
    });
    await flushAsync();
    const scnDoc = controller.exportDocument();
    expect(scnDoc.canvas.motion?.scenarios).toHaveLength(1);
    expect(JSON.stringify(scnDoc)).not.toContain("99999");

    const seen: Record<number, ReturnType<typeof projectScenarioInputs>> = {};
    const player = createScenarioPlayer(
      () => ({
        seekSimulation: (packets, pos) => {
          const active = [...packets].reverse().find((p) => p.at <= pos);
          if (active) seen[pos] = active.frame;
        },
        setMotionSimulation: vi.fn(),
      }),
      () => {},
    );
    player.load(scnDoc, scnDoc.canvas.motion!.scenarios![0]!);
    player.seek(1000);
    const snap1000 = structuredClone(seen[1000]);
    player.seek(2500);
    const snap2500 = structuredClone(seen[2500]);
    player.seek(1000);
    expect(seen[1000]).toEqual(snap1000);
    player.seek(2500);
    expect(seen[2500]).toEqual(snap2500);
    player.close();

    // Zero non-GET device requests
    for (const call of dataRequestExecutor.mock.calls) {
      expect(call[0].method).toBe("GET");
    }

    // Overwrite requires approval
    transport.emit(convId, "turn-scn-ow", "turn.started", { status: "running" });
    transport.emit(convId, "turn-scn-ow", "tool_call.requested", {
      summary: "覆盖场景",
      argumentsHash: "f".repeat(64),
      toolCall: {
        toolCallId: "tc-scn-ow",
        name: "motion.scenario.save",
        arguments: {
          name: "故障恢复",
          frames: faultFrames,
          overwriteExisting: true,
          expectedRevision: controller.getSnapshot().documentRevision,
          fencingToken: 3,
        },
      },
    });
    await flushAsync();
    expect(client.getSnapshot().pendingApproval).toBeDefined();
    await client.rejectActionProposal();

    const scnReceipt = transport.commands.find(
      (c) => c.commandType === "tool.receipt" && c.payload.receipt.toolCallId === "tc-scn-save",
    );
    if (scnReceipt?.commandType === "tool.receipt") {
      expect(controller.actions.undoBatch(scnReceipt.payload.receipt.batchId).status).toBe(
        "changed",
      );
    }
    expect(controller.exportDocument().canvas.motion?.scenarios ?? []).toHaveLength(0);
    client.dispose();
  });
});
