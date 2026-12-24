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
  type DataRequestExecutor,
  type MaterialItem,
  type MotionReport,
  type MotionSources,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { inspectMotion } from "../../../editor-core/src/runtime/motionDiagnostics";
import { evaluateStyleRules } from "../../../editor-core/src/runtime/styleRules";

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

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

const capabilities: AgentCapabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

const pumpMaterial: MaterialItem = {
  type: "rect",
  name: "循环泵",
  category: "hvac",
  thumbnail: "",
  defaultVisual: { width: 80, height: 80, renderType: "svg" },
  impeller: { partId: "impeller-1", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};

function createPumpNode(id: string, x: number): NodeInstance {
  return {
    id,
    type: "rect",
    name: "循环泵",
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
    motion: {
      rotation: {
        enabled: true,
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        direction: "clockwise",
        target: { kind: "impeller", partId: "impeller-1", version: "1" },
        feedback: { propertyId: "runningStatus", running: 42, offline: 17 },
        parameter: {
          target: "rpm",
          source: "linear",
          followMs: 0,
          propertyId: "rpm",
          inputStart: 0,
          inputEnd: 100,
          outputStart: 0,
          outputEnd: 60,
        },
      },
      styles: [
        {
          id: "high-temp",
          name: "高温橙",
          enabled: true,
          priority: 80,
          propertyId: "temp",
          min: 80,
          max: 120,
          fill: "#f97316",
        },
        {
          id: "fault-red",
          name: "故障红",
          enabled: true,
          priority: 100,
          propertyId: "fault",
          equals: true,
          fill: "#dc2626",
        },
      ],
    },
  };
}

class MotionInspectTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  subscriber?: AgentEventSubscriber;
  private sequence = 0;

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.create") {
      this.emit(command.conversationId, undefined, "conversation.created", { title: "诊断会话" });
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
      documentRef: "doc-motion-react",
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
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  stageRef.current = null;
});

describe("ReactEditorShell Agent motion inspection (#69)", () => {
  it("clarifies duplicate pumps, distinguishes reasons, redacts unauthorized values without client recreation, and makes zero writes", async () => {
    const editor = createHeadlessEditor();
    const doc = editor.exportDocument();
    doc.dataSources.connections["conn-1"] = {
      id: "conn-1",
      name: "冷站连接",
      baseUrl: "https://internal.example.local",
      timeoutMs: 5000,
      auth: { kind: "bearer", credentialRef: "SECRET_CREDENTIAL_REF_69" },
      headers: { "X-Secret": "HEADER_SECRET_69" },
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
      },
    };
    const pump1 = createPumpNode("pump-1", 100);
    const pump2 = createPumpNode("pump-2", 260);
    doc.nodes = [pump1, pump2];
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

    let currentReport: MotionReport;
    const setReport = (opts: { rpmStatus: "empty" | "ok"; paused: boolean; canRead: boolean }) => {
      const sources: MotionSources = {
        bindings: doc.dataSources.bindings,
        readings: [
          {
            connectionId: "conn-1",
            deviceId: "dev-p1",
            propertyId: "runningStatus",
            status: "ok",
            origin: "realtime",
            freshness: "fresh",
          },
          {
            connectionId: "conn-1",
            deviceId: "dev-p1",
            propertyId: "rpm",
            status: opts.rpmStatus,
            origin: "realtime",
            freshness: "fresh",
          },
        ],
        canRead: () => opts.canRead,
      };
      const paint = evaluateStyleRules(pump1.motion!.styles!, {
        temp: 95.123,
        fault: true,
      });
      currentReport = inspectMotion(
        pump1,
        {
          target: {
            value: 42,
            issue: undefined,
            numeric: opts.rpmStatus === "empty" ? null : 50,
            numericIssue: opts.rpmStatus === "empty" ? "missingField" : undefined,
            directionValue: undefined,
            part: true,
            delayed: false,
          },
          body: opts.paused
            ? {
                moving: false,
                angle: true,
                degrees: 12,
                current: 30,
                elapsedMs: 500,
                ended: undefined,
              }
            : undefined,
        },
        paint,
        { runningStatus: 42, temp: 95.123, fault: true },
        {},
        sources,
        "live",
        opts.paused,
        "full",
      );
    };
    setReport({ rpmStatus: "empty", paused: false, canRead: true });

    stageRef.current = {
      setConnectionPortEditTarget: vi.fn(),
      setAgentHighlights: vi.fn(),
      clearAgentHighlights: vi.fn(),
      setConnectionPortClarification: vi.fn(),
      setMotionSources: vi.fn(),
      inspectMotion: (id: string) => (id === "pump-1" ? currentReport : undefined),
    } as unknown as StageHandle;

    const transport = new MotionInspectTransport();
    const negotiateSpy = vi.spyOn(transport, "negotiateCapabilities");
    const commitAgentDocument = vi.fn(async () => ({ commitId: "commit-1", revision: 1 }));
    const dataRequestExecutor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      headers: {},
      body: "[]",
    }));
    const agentConfig = {
      documentRef: "doc-motion-react",
      transport,
      serverCapabilities: capabilities,
      documentCommitAdapter: { commitAgentDocument },
      onDiagnostic: vi.fn(),
    };
    const controller = createEditorController({
      initialDocument: doc,
      initialSession: { materials: [pumpMaterial] },
    });
    const initialRevision = controller.getSnapshot().documentRevision;

    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const render = (canReadMotionValue: (nodeId: string, propertyId: string) => boolean) =>
      act(async () => {
        root.render(
          <ReactEditorShell
            controller={controller}
            agent={agentConfig}
            dataRequestExecutor={dataRequestExecutor}
            canReadMotionValue={canReadMotionValue}
          />,
        );
      });

    await render(() => true);
    await flushAsync();

    const conversationId = transport.commands.find(
      (cmd) => cmd.commandType === "conversation.create",
    )?.conversationId;
    expect(conversationId).toBeTruthy();
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    // 1. Duplicate name clarification
    await act(async () => {
      transport.emit(conversationId!, "turn-1", "turn.started", { status: "running" });
      transport.emit(conversationId!, "turn-1", "tool_call.requested", {
        summary: "检查循环泵",
        toolCall: {
          toolCallId: "tc-1",
          name: "motion.inspect",
          arguments: { query: { name: "循环泵" } },
        },
      });
    });
    await flushAsync();

    const clarifyCmd = transport.commands.find(
      (cmd) => cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-1",
    );
    expect(clarifyCmd?.commandType === "tool.result" && clarifyCmd.payload.result).toMatchObject({
      name: "motion.inspect",
      status: "needs_clarification",
      data: {
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
          { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
        ],
      },
    });
    expect(stageRef.current?.setAgentHighlights).toHaveBeenCalled();

    // 2. Inspect resolved target: missing speed + rule overridden
    await act(async () => {
      transport.emit(conversationId!, "turn-1", "tool_call.requested", {
        summary: "检查 pump-1",
        toolCall: {
          toolCallId: "tc-2",
          name: "motion.inspect",
          arguments: { targetId: "pump-1" },
        },
      });
    });
    await flushAsync();
    const inspectCmd = transport.commands.find(
      (cmd) => cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-2",
    );
    expect(inspectCmd?.commandType === "tool.result" && inspectCmd.payload.result).toMatchObject({
      name: "motion.inspect",
      status: "noop",
      data: {
        resolvedTarget: { id: "pump-1", name: "循环泵" },
        diagnostics: {
          reasons: expect.arrayContaining([
            expect.objectContaining({ code: "missing_speed" }),
            expect.objectContaining({
              code: "rule_overridden",
              winnerRuleId: "fault-red",
            }),
          ]),
          suggestions: expect.arrayContaining([
            expect.objectContaining({ code: "check_speed_binding" }),
          ]),
        },
      },
    });
    expect(JSON.stringify(inspectCmd)).not.toContain("SECRET_CREDENTIAL_REF_69");
    expect(JSON.stringify(inspectCmd)).not.toContain("HEADER_SECRET_69");

    // 3. Toggle canReadMotionValue to false and verify paused + redacted WITHOUT recreating client
    setReport({ rpmStatus: "ok", paused: true, canRead: false });
    await render(() => false);
    expect(negotiateSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      transport.emit(conversationId!, "turn-1", "tool_call.requested", {
        summary: "再次检查 pump-1",
        toolCall: {
          toolCallId: "tc-3",
          name: "motion.inspect",
          arguments: { targetId: "pump-1" },
        },
      });
    });
    await flushAsync();
    const pausedCmd = transport.commands.find(
      (cmd) => cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-3",
    );
    expect(pausedCmd?.commandType === "tool.result" && pausedCmd.payload.result).toMatchObject({
      name: "motion.inspect",
      status: "noop",
      data: {
        diagnostics: {
          paused: true,
          reasons: expect.arrayContaining([
            expect.objectContaining({ code: "playback_paused" }),
            expect.objectContaining({ code: "value_redacted" }),
          ]),
        },
      },
    });
    expect(JSON.stringify(pausedCmd)).not.toContain("95.123");
    expect(JSON.stringify(pausedCmd)).not.toContain("SECRET_CREDENTIAL_REF_69");

    // Pure query guarantees
    expect(controller.getSnapshot().documentRevision).toBe(initialRevision);
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(transport.commands.some((cmd) => cmd.commandType.startsWith("write_lease."))).toBe(
      false,
    );
    expect(transport.commands.some((cmd) => cmd.commandType === "tool.receipt")).toBe(false);
    expect(
      dataRequestExecutor.mock.calls.some(
        ([request]) => request.method !== "GET" || !request.readOnly,
      ),
    ).toBe(false);

    await act(async () => root.unmount());
  });
});
