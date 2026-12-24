import type { AgentEditorToolCall } from "@ek-aiot/agent-protocol";
import { describe, expect, it, vi } from "vitest";

import {
  createEditorToolCanvasSettingsObservation,
  createEditorToolExecutor,
  createEditorToolTopologicalConnectionObservation,
  type EditorToolCommandResult,
  type EditorToolCommand,
  type EditorToolPort,
} from "../index";

describe("shared EditorToolExecutor", () => {
  it("keeps route waypoints in world space while transforming route drawing points", () => {
    expect(
      createEditorToolTopologicalConnectionObservation({
        connection: {
          id: "connection-1",
          source: { nodeId: "source", portId: "outlet" },
          target: { nodeId: "target", portId: "inlet" },
          routeNodeId: "route-1",
        },
        route: {
          visual: { x: 100, y: 50, rotation: 0, scaleX: 2, scaleY: 3 },
          geometry: {
            mode: "free",
            waypoints: [{ id: "waypoint-1", position: { x: 160, y: 80 } }],
            points: [
              { x: 0, y: 0 },
              { x: 30, y: 10 },
            ],
          },
        },
      }),
    ).toMatchObject({
      waypoints: [{ waypointId: "waypoint-1", worldPosition: { x: 160, y: 80 } }],
      routeWorldPoints: [
        { x: 100, y: 50 },
        { x: 160, y: 80 },
      ],
    });
  });

  it("reads the workspace exclusively through a framework-neutral EditorToolPort", () => {
    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const port = {
      getSnapshot: () => ({
        documentRevision: 7,
        snapshotRevision: 11,
        nodes: [
          {
            id: "pump",
            type: "rect",
            name: "Pump",
            visual: {
              x: 10,
              y: 20,
              width: 80,
              height: 40,
              rotation: 0,
              zIndex: 0,
              scaleX: 1,
              scaleY: 1,
              opacity: 1,
              visible: true,
              fill: "#ffffff",
              stroke: "#0f172a",
              strokeWidth: 2,
            },
            connectionPorts: [
              {
                nodeId: "pump",
                portId: "author-outlet",
                name: "Author outlet",
                description: "Created on this instance",
                role: "outlet",
                category: "process-piping",
                medium: "water",
                worldPosition: { x: 90, y: 40 },
                worldDirection: { x: 1, y: 0 },
                occupied: true,
                occupiedByConnectionId: "connection-1",
              },
            ],
            businessData: { dataBindings: [] },
          },
        ],
        selectedNodeIds: [],
        materials: [],
        canvas: {
          sizeMode: "fit",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          grid: {
            enabled: true,
            size: 20,
            color: "#d1d5db",
            opacity: 0.5,
            strokeWidth: 1,
          },
        },
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      executeCommand,
      breakHistoryMerge: vi.fn(),
      exportDocument: () => ({ id: "document-1" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    } satisfies EditorToolPort<{ id: string }>;

    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute({
        toolCallId: "workspace-summary",
        name: "workspace.get_summary",
        arguments: {},
      }),
    ).toEqual({
      toolCallId: "workspace-summary",
      name: "workspace.get_summary",
      status: "noop",
      summary: "工作区包含 1 个节点，当前选择 0 个。",
      data: {
        documentRevision: 7,
        snapshotRevision: 11,
        nodeCount: 1,
        selectedCount: 0,
        materialCount: 0,
        underlay: null,
      },
    });
    expect(
      executor.execute({
        toolCallId: "canvas-settings-default",
        name: "canvas.get_settings",
        arguments: {},
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision: 7,
        settings: {
          sizeMode: "fit",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          snapping: { enabled: false },
          underlay: null,
        },
      },
    });
    expect(
      executor.execute({
        toolCallId: "port-observation",
        name: "nodes.get",
        arguments: { targetIds: ["pump"], fields: ["connectionPorts"] },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        items: [
          {
            connectionPorts: [
              {
                nodeId: "pump",
                portId: "author-outlet",
                name: "Author outlet",
                description: "Created on this instance",
                role: "outlet",
                category: "process-piping",
                medium: "water",
                worldPosition: { x: 90, y: 40 },
                worldDirection: { x: 1, y: 0 },
                occupied: true,
                occupiedByConnectionId: "connection-1",
              },
            ],
          },
        ],
      },
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it("observes topology with bounded projections and port clarification without canvas effects", () => {
    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const showHighlights = vi.fn();
    const port = {
      getSnapshot: () => ({
        documentRevision: 12,
        snapshotRevision: 18,
        nodes: [
          toolNode("pump-a", "Pump A", 0, [
            connectionPort("pump-a", "outlet", "Outlet A", "outlet", 80, 20, "water"),
          ]),
          toolNode("pump-b", "Pump B", 0, [
            connectionPort("pump-b", "outlet", "Outlet B", "outlet", 80, 60, "water"),
          ]),
          toolNode("tank-a", "Tank A", 220, [
            connectionPort("tank-a", "inlet", "Inlet A", "inlet", 220, 20, "water"),
          ]),
          toolNode("tank-b", "Tank B", 220, [
            connectionPort("tank-b", "inlet", "Inlet B", "inlet", 220, 60, "water"),
          ]),
          toolNode("source-free", "Free Pump", 0, [
            connectionPort(
              "source-free",
              "outlet",
              "Free outlet",
              "outlet",
              80,
              140,
              "water",
              false,
            ),
          ]),
          toolNode("target-free-a", "Free Tank A", 220, [
            connectionPort(
              "target-free-a",
              "inlet",
              "Free inlet A",
              "inlet",
              220,
              140,
              "water",
              false,
            ),
          ]),
          toolNode("target-free-b", "Free Tank B", 220, [
            connectionPort(
              "target-free-b",
              "inlet",
              "Free inlet B",
              "inlet",
              220,
              180,
              "water",
              false,
            ),
          ]),
          toolNode("visual-pipe", "Visual Pipe", 90),
        ],
        topologicalConnections: [
          {
            id: "connection-a",
            source: { nodeId: "pump-a", portId: "outlet" },
            target: { nodeId: "tank-a", portId: "inlet" },
            routeNodeId: "route-a",
            routeMode: "orthogonal" as const,
            waypoints: [{ waypointId: "waypoint-a", worldPosition: { x: 140, y: 20 } }],
            routeWorldPoints: [
              { x: 80, y: 20 },
              { x: 220, y: 20 },
            ],
          },
          {
            id: "connection-b",
            source: { nodeId: "pump-b", portId: "outlet" },
            target: { nodeId: "tank-b", portId: "inlet" },
            routeNodeId: "route-b",
            routeMode: "free" as const,
            waypoints: [],
            routeWorldPoints: [
              { x: 80, y: 60 },
              { x: 80, y: 120 },
              { x: 220, y: 120 },
            ],
          },
          {
            id: "connection-invalid",
            source: { nodeId: "pump-a", portId: "missing" },
            target: { nodeId: "tank-a", portId: "inlet" },
            routeNodeId: "route-invalid",
            routeMode: "orthogonal" as const,
            waypoints: [],
            routeWorldPoints: [
              { x: 80, y: 100 },
              { x: 220, y: 100 },
            ],
          },
        ],
        selectedNodeIds: [],
        materials: [],
        canvas: toolCanvas,
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      executeCommand,
      breakHistoryMerge: vi.fn(),
      exportDocument: () => ({ id: "document-1" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights,
      clearHighlights: vi.fn(),
    } satisfies EditorToolPort<{ id: string }>;
    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute({
        toolCallId: "connection-page",
        name: "connections.find",
        arguments: {
          query: { intersects: { x: 70, y: 10, width: 160, height: 20 } },
          fields: ["id", "source", "target", "routeNodeId", "routeMode", "waypoints"],
          limit: 1,
        },
      }),
    ).toEqual({
      toolCallId: "connection-page",
      name: "connections.find",
      status: "noop",
      summary: "找到 1 条拓扑连接，返回 1 条。",
      data: {
        documentRevision: 12,
        items: [
          {
            id: "connection-a",
            source: { nodeId: "pump-a", portId: "outlet" },
            target: { nodeId: "tank-a", portId: "inlet" },
            routeNodeId: "route-a",
            routeMode: "orthogonal",
            waypoints: [{ waypointId: "waypoint-a", worldPosition: { x: 140, y: 20 } }],
          },
        ],
        total: 1,
      },
    });

    expect(
      executor.execute({
        toolCallId: "connection-invalid-cursor",
        name: "connections.find",
        arguments: { cursor: "not-a-cursor" },
      }),
    ).toMatchObject({
      status: "failed",
      data: {
        documentRevision: 12,
        error: { code: "invalid_route_input", details: {} },
      },
    });

    expect(
      executor.execute({
        toolCallId: "connection-spatial-near-miss",
        name: "connections.find",
        arguments: { query: { intersects: { x: 140, y: 80, width: 10, height: 10 } } },
      }),
    ).toMatchObject({ status: "noop", data: { documentRevision: 12, items: [], total: 0 } });

    expect(
      executor.execute({
        toolCallId: "connection-get",
        name: "connections.get",
        arguments: { connectionIds: ["connection-b", "missing"], fields: ["id", "source"] },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision: 12,
        total: 1,
        items: [{ id: "connection-b", source: { nodeId: "pump-b", portId: "outlet" } }],
      },
    });

    expect(
      executor.execute({
        toolCallId: "connection-clarify",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["source-free", "target-free-a", "target-free-b"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({
      status: "needs_clarification",
      data: {
        documentRevision: 12,
        candidates: [
          {
            candidateId: "candidate-1",
            targetId: "target-free-a",
            portId: "inlet",
            role: "inlet",
            category: "process-piping",
            medium: "water",
            occupied: false,
            worldPosition: { x: 220, y: 140 },
          },
          {
            candidateId: "candidate-2",
            targetId: "target-free-b",
            portId: "inlet",
            role: "inlet",
            category: "process-piping",
            medium: "water",
            occupied: false,
            worldPosition: { x: 220, y: 180 },
          },
        ],
      },
    });
    expect(showHighlights).toHaveBeenCalledWith(
      expect.objectContaining({
        toolCallId: "connection-clarify",
        documentRevision: 12,
        candidates: expect.arrayContaining([
          expect.objectContaining({ targetId: "target-free-a", portId: "inlet" }),
          expect.objectContaining({ targetId: "target-free-b", portId: "inlet" }),
        ]),
      }),
    );
    expect(
      executor.execute({
        toolCallId: "connection-unique-pair",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["source-free", "target-free-a"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision: 12,
        items: [
          {
            source: { nodeId: "source-free", portId: "outlet" },
            target: { nodeId: "target-free-a", portId: "inlet" },
          },
        ],
        total: 1,
      },
    });
    expect(
      executor.execute({
        toolCallId: "connection-no-free-pair",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["pump-a", "target-free-a"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({ status: "noop", data: { documentRevision: 12, items: [], total: 0 } });
    expect(
      executor.execute({
        toolCallId: "connection-empty",
        name: "connections.find",
        arguments: { query: { connectionIds: ["visual-pipe"] }, resolveTarget: true },
      }),
    ).toMatchObject({ status: "noop", data: { documentRevision: 12, items: [], total: 0 } });
    expect(
      executor.execute({
        toolCallId: "connection-invalid",
        name: "connections.find",
        arguments: {
          query: { connectionIds: ["connection-invalid"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({ status: "noop", data: { documentRevision: 12, items: [], total: 0 } });
    expect(executeCommand).not.toHaveBeenCalled();
    expect(port.getSnapshot().documentRevision).toBe(12);
    expect(port.getSnapshot().history.canUndo).toBe(false);
  });

  it("executes a resolved topology create through one persistent command", () => {
    let documentRevision = 4;
    const breakHistoryMerge = vi.fn();
    const executeCommand = vi.fn((command: EditorToolCommand): EditorToolCommandResult => {
      expect(command).toEqual({
        kind: "connections.create",
        batchId: "topology-batch",
        source: { nodeId: "source", portId: "outlet" },
        target: { nodeId: "target", portId: "inlet" },
        routeMode: "free",
        waypoints: [
          {
            id: "create-connection:waypoint:1",
            position: { x: 140, y: 100 },
          },
        ],
      });
      documentRevision += 1;
      return {
        status: "changed",
        output: {
          affectedNodeIds: ["source", "target", "route-1"],
          affectedConnectionIds: ["connection-1"],
          affectedRouteNodeIds: ["route-1"],
        },
      } as EditorToolCommandResult;
    });
    const port = {
      getSnapshot: () => ({
        documentRevision,
        snapshotRevision: documentRevision,
        nodes: [
          toolNode("source", "Source", 0, [
            connectionPort("source", "outlet", "Outlet", "outlet", 80, 20, "water", false),
          ]),
          toolNode("target", "Target", 220, [
            connectionPort("target", "inlet", "Inlet", "inlet", 220, 20, "water", false),
          ]),
        ],
        topologicalConnections: [],
        selectedNodeIds: [],
        materials: [],
        canvas: toolCanvas,
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      executeCommand,
      breakHistoryMerge,
      exportDocument: () => ({ id: "document-1" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    } satisfies EditorToolPort<{ id: string }>;
    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute(
        {
          toolCallId: "create-connection",
          name: "connections.create",
          arguments: {
            source: { nodeId: "source", portId: "outlet" },
            target: { nodeId: "target", portId: "inlet" },
            routeMode: "free",
            waypoints: [{ worldPosition: { x: 140, y: 100 } }],
            expectedRevision: 4,
            fencingToken: 11,
          },
        },
        { batchId: "topology-batch" },
      ),
    ).toEqual({
      toolCallId: "create-connection",
      name: "connections.create",
      status: "changed",
      summary: "拓扑连接已创建。",
      data: {
        previousDocumentRevision: 4,
        documentRevision: 5,
        affectedNodeIds: ["source", "target", "route-1"],
        affectedConnectionIds: ["connection-1"],
        affectedRouteNodeIds: ["route-1"],
      },
    });
    expect(breakHistoryMerge).toHaveBeenCalledOnce();
  });

  it("creates a resolved topology branch through one persistent command", () => {
    let documentRevision = 7;
    const breakHistoryMerge = vi.fn();
    const executeCommand = vi.fn((command: EditorToolCommand): EditorToolCommandResult => {
      expect(command).toEqual({
        kind: "connections.create_branch",
        batchId: "branch-batch",
        fittingMaterialType: "process_tee",
        worldPosition: { x: 300, y: 220 },
        connections: [
          {
            source: { kind: "external", nodeId: "pump", portId: "discharge" },
            target: { kind: "fitting", portId: "inlet" },
          },
          {
            source: { kind: "fitting", portId: "outlet-a" },
            target: { kind: "external", nodeId: "tank-a", portId: "inlet" },
            routeMode: "free",
            waypoints: [
              {
                id: "create-branch:connection:2:waypoint:1",
                position: { x: 480, y: 120 },
              },
            ],
          },
        ],
      });
      documentRevision += 1;
      return {
        status: "changed",
        output: {
          fittingNodeId: "tee-1",
          connectionIds: ["connection-1", "connection-2"],
          routeNodeIds: ["route-1", "route-2"],
          affectedNodeIds: ["tee-1", "pump", "tank-a", "route-1", "route-2"],
          affectedConnectionIds: ["connection-1", "connection-2"],
          affectedRouteNodeIds: ["route-1", "route-2"],
        },
      } as EditorToolCommandResult;
    });
    const port = topologyMutationPort({
      getDocumentRevision: () => documentRevision,
      executeCommand,
    });
    port.breakHistoryMerge = breakHistoryMerge;
    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute(
        {
          toolCallId: "create-branch",
          name: "connections.create_branch",
          arguments: {
            fittingMaterialType: "process_tee",
            worldPosition: { x: 300, y: 220 },
            connections: [
              {
                source: { kind: "external", nodeId: "pump", portId: "discharge" },
                target: { kind: "fitting", portId: "inlet" },
              },
              {
                source: { kind: "fitting", portId: "outlet-a" },
                target: { kind: "external", nodeId: "tank-a", portId: "inlet" },
                routeMode: "free",
                waypoints: [{ worldPosition: { x: 480, y: 120 } }],
              },
            ],
            expectedRevision: 7,
            fencingToken: 11,
          },
        },
        { batchId: "branch-batch" },
      ),
    ).toEqual({
      toolCallId: "create-branch",
      name: "connections.create_branch",
      status: "changed",
      summary: "拓扑分支已创建。",
      data: {
        previousDocumentRevision: 7,
        documentRevision: 8,
        fittingNodeId: "tee-1",
        connectionIds: ["connection-1", "connection-2"],
        routeNodeIds: ["route-1", "route-2"],
        affectedNodeIds: ["tee-1", "pump", "tank-a", "route-1", "route-2"],
        affectedConnectionIds: ["connection-1", "connection-2"],
        affectedRouteNodeIds: ["route-1", "route-2"],
      },
    });
    expect(breakHistoryMerge).toHaveBeenCalledOnce();
  });

  it("promotes an explicitly resolved visual pipe through one persistent command", () => {
    let documentRevision = 8;
    const executeCommand = vi.fn((command: EditorToolCommand): EditorToolCommandResult => {
      expect(command).toEqual({
        kind: "connections.promote",
        batchId: "promote-batch",
        visualPipeNodeId: "visual-pipe",
        source: { nodeId: "source", portId: "outlet" },
        target: { nodeId: "target", portId: "inlet" },
      });
      documentRevision += 1;
      return {
        status: "changed",
        output: {
          affectedNodeIds: ["visual-pipe", "source", "target", "route-2"],
          affectedConnectionIds: ["connection-2"],
          affectedRouteNodeIds: ["route-2"],
        },
      } as EditorToolCommandResult;
    });
    const port = topologyMutationPort({
      getDocumentRevision: () => documentRevision,
      executeCommand,
    });
    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute(
        {
          toolCallId: "promote-connection",
          name: "connections.promote",
          arguments: {
            visualPipeNodeId: "visual-pipe",
            source: { nodeId: "source", portId: "outlet" },
            target: { nodeId: "target", portId: "inlet" },
            expectedRevision: 8,
            fencingToken: 11,
          },
        },
        { batchId: "promote-batch" },
      ),
    ).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 8,
        documentRevision: 9,
        affectedNodeIds: ["visual-pipe", "source", "target", "route-2"],
        affectedConnectionIds: ["connection-2"],
        affectedRouteNodeIds: ["route-2"],
      },
    });
  });

  it("reconnects one resolved endpoint and preserves explicit route intent", () => {
    let documentRevision = 12;
    const executeCommand = vi.fn((command: EditorToolCommand): EditorToolCommandResult => {
      expect(command).toEqual({
        kind: "connections.reconnect",
        batchId: "reconnect-batch",
        connectionId: "connection-1",
        endpoint: "target",
        replacement: { nodeId: "target-2", portId: "inlet" },
        routeMode: "free",
        waypoints: [{ id: "reconnect-connection:waypoint:1", position: { x: 160, y: 120 } }],
      });
      documentRevision += 1;
      return {
        status: "changed",
        output: {
          affectedNodeIds: ["source", "target", "target-2", "route-1"],
          affectedConnectionIds: ["connection-1"],
          affectedRouteNodeIds: ["route-1"],
        },
      } as EditorToolCommandResult;
    });
    const executor = createEditorToolExecutor({
      port: topologyMutationPort({ getDocumentRevision: () => documentRevision, executeCommand }),
    });

    expect(
      executor.execute(
        {
          toolCallId: "reconnect-connection",
          name: "connections.reconnect",
          arguments: {
            connectionId: "connection-1",
            endpoint: "target",
            replacement: { nodeId: "target-2", portId: "inlet" },
            routeMode: "free",
            waypoints: [{ worldPosition: { x: 160, y: 120 } }],
            expectedRevision: 12,
            fencingToken: 11,
          },
        },
        { batchId: "reconnect-batch" },
      ),
    ).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 12,
        documentRevision: 13,
        affectedConnectionIds: ["connection-1"],
        affectedRouteNodeIds: ["route-1"],
      },
    });
  });

  it("returns structured route details when rerouting has no persistent effect", () => {
    const executeCommand = vi.fn((command: EditorToolCommand): EditorToolCommandResult => {
      expect(command).toEqual({
        kind: "connections.reroute",
        batchId: "reroute-batch",
        connectionId: "connection-1",
        routeMode: "orthogonal",
        waypoints: [{ id: "reroute-connection:waypoint:1", position: { x: 140, y: 80 } }],
      });
      return {
        status: "failed",
        reason: "execution-error",
        message: "Connection route was not found",
        domainError: {
          code: "route_not_found",
          message: "Connection route was not found",
          details: {
            blockingObstacleIds: ["obstacle-1"],
            conflictingWaypointIds: ["reroute-connection:waypoint:1"],
          },
        },
      };
    });
    const executor = createEditorToolExecutor({
      port: topologyMutationPort({ getDocumentRevision: () => 20, executeCommand }),
    });

    expect(
      executor.execute(
        {
          toolCallId: "reroute-connection",
          name: "connections.reroute",
          arguments: {
            connectionId: "connection-1",
            routeMode: "orthogonal",
            waypoints: [{ worldPosition: { x: 140, y: 80 } }],
            expectedRevision: 20,
            fencingToken: 11,
          },
        },
        { batchId: "reroute-batch" },
      ),
    ).toEqual({
      toolCallId: "reroute-connection",
      name: "connections.reroute",
      status: "failed",
      summary: "拓扑连接重新布线失败。",
      data: {
        documentRevision: 20,
        error: {
          code: "route_not_found",
          message: "Connection route was not found",
          details: {
            blockingObstacleIds: ["obstacle-1"],
            conflictingWaypointIds: ["reroute-connection:waypoint:1"],
          },
        },
      },
    });
  });

  it("rejects a topology write without an execution batch before invoking the port", () => {
    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const executor = createEditorToolExecutor({
      port: topologyMutationPort({ getDocumentRevision: () => 20, executeCommand }),
    });

    expect(
      executor.execute({
        toolCallId: "reroute-without-batch",
        name: "connections.reroute",
        arguments: {
          connectionId: "connection-1",
          expectedRevision: 20,
          fencingToken: 11,
        },
      }),
    ).toEqual({
      toolCallId: "reroute-without-batch",
      name: "connections.reroute",
      status: "failed",
      summary: "持久拓扑写入缺少执行批次。",
      data: {
        documentRevision: 20,
        error: {
          code: "missing_execution_batch",
          message: "Execution Batch is required.",
          details: {},
        },
      },
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it("reports sanitized canvas underlay metadata in workspace.get_summary and canvas.get_settings without leaking src", () => {
    const secretSrc = "data:application/pdf;base64,TOP_SECRET_FLOORPLAN_BYTES";
    const observedWithoutUnderlay = createEditorToolCanvasSettingsObservation(toolCanvas);
    expect(observedWithoutUnderlay).not.toHaveProperty("underlay");

    const observedWithUnderlay = createEditorToolCanvasSettingsObservation({
      ...toolCanvas,
      underlay: {
        kind: "pdf",
        src: secretSrc,
        page: 3,
        pageSize: { width: 842, height: 595 },
        width: 1123,
        height: 794,
        opacity: 0.75,
        visible: false,
        fileName: "confidential-plant.pdf",
      } as unknown as NonNullable<
        Parameters<typeof createEditorToolCanvasSettingsObservation>[0]["underlay"]
      >,
    });
    expect(observedWithUnderlay.underlay).toEqual({
      kind: "pdf",
      width: 1123,
      height: 794,
      page: 3,
      visible: false,
    });
    expect(JSON.stringify(observedWithUnderlay)).not.toContain("src");
    expect(JSON.stringify(observedWithUnderlay)).not.toContain(secretSrc);
    expect(JSON.stringify(observedWithUnderlay)).not.toContain("confidential-plant.pdf");

    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const port = {
      getSnapshot: () => ({
        documentRevision: 9,
        snapshotRevision: 14,
        nodes: [],
        selectedNodeIds: [],
        materials: [],
        canvas: {
          ...toolCanvas,
          // Simulate an unsanitized custom EditorToolPort passing extra underlay properties.
          underlay: {
            kind: "pdf" as const,
            src: secretSrc,
            page: 2,
            pageSize: { width: 842, height: 595 },
            width: 1123,
            height: 794,
            opacity: 0.8,
            visible: true,
            fileName: "confidential-plant.pdf",
          },
        },
        snapping: { enabled: true },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      executeCommand,
      breakHistoryMerge: vi.fn(),
      exportDocument: () => ({ id: "doc-underlay" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    } satisfies EditorToolPort<{ id: string }>;

    const executor = createEditorToolExecutor({ port });

    const summaryResult = executor.execute({
      toolCallId: "summary-underlay",
      name: "workspace.get_summary",
      arguments: {},
    });
    expect(summaryResult).toEqual({
      toolCallId: "summary-underlay",
      name: "workspace.get_summary",
      status: "noop",
      summary: "工作区包含 0 个节点，当前选择 0 个，含 PDF 底图（1123×794，第 2 页，可见）。",
      data: {
        documentRevision: 9,
        snapshotRevision: 14,
        nodeCount: 0,
        selectedCount: 0,
        materialCount: 0,
        underlay: {
          kind: "pdf",
          width: 1123,
          height: 794,
          page: 2,
          visible: true,
        },
      },
    });
    expect(JSON.stringify(summaryResult)).not.toContain("src");
    expect(JSON.stringify(summaryResult)).not.toContain(secretSrc);

    const defaultSettingsResult = executor.execute({
      toolCallId: "settings-underlay-default",
      name: "canvas.get_settings",
      arguments: {},
    });
    expect(defaultSettingsResult).toMatchObject({
      status: "noop",
      data: {
        documentRevision: 9,
        settings: {
          underlay: {
            kind: "pdf",
            width: 1123,
            height: 794,
            page: 2,
            visible: true,
          },
        },
      },
    });
    expect(JSON.stringify(defaultSettingsResult)).not.toContain("src");
    expect(JSON.stringify(defaultSettingsResult)).not.toContain(secretSrc);

    const projectedUnderlayResult = executor.execute({
      toolCallId: "settings-underlay-only",
      name: "canvas.get_settings",
      arguments: { fields: ["underlay"] },
    });
    expect(projectedUnderlayResult).toEqual({
      toolCallId: "settings-underlay-only",
      name: "canvas.get_settings",
      status: "noop",
      summary: "读取 1 个画布设置字段。",
      data: {
        documentRevision: 9,
        settings: {
          underlay: {
            kind: "pdf",
            width: 1123,
            height: 794,
            page: 2,
            visible: true,
          },
        },
      },
    });

    const withoutUnderlayField = executor.execute({
      toolCallId: "settings-bg-only",
      name: "canvas.get_settings",
      arguments: { fields: ["backgroundColor"] },
    });
    expect(withoutUnderlayField).toEqual({
      toolCallId: "settings-bg-only",
      name: "canvas.get_settings",
      status: "noop",
      summary: "读取 1 个画布设置字段。",
      data: {
        documentRevision: 9,
        settings: { backgroundColor: "#ffffff" },
      },
    });

    expect(() =>
      executor.execute(
        {
          toolCallId: "update-underlay-forbidden",
          name: "canvas.update_settings",
          arguments: {
            settings: {
              underlay: { visible: false },
            },
            expectedRevision: 9,
            fencingToken: 1,
          },
        } as unknown as AgentEditorToolCall,
        { batchId: "batch-forbidden" },
      ),
    ).toThrowError(/Agent editor tool call/);
    expect(executeCommand).not.toHaveBeenCalled();
  });
});

function topologyMutationPort(params: {
  getDocumentRevision: () => number;
  executeCommand: (command: EditorToolCommand) => EditorToolCommandResult;
}): EditorToolPort<{ id: string }> {
  return {
    getSnapshot: () => ({
      documentRevision: params.getDocumentRevision(),
      snapshotRevision: params.getDocumentRevision(),
      nodes: [
        toolNode("source", "Source", 0, [
          connectionPort("source", "outlet", "Outlet", "outlet", 80, 20, "water", false),
        ]),
        toolNode("target", "Target", 220, [
          connectionPort("target", "inlet", "Inlet", "inlet", 220, 20, "water", false),
        ]),
        toolNode("visual-pipe", "Visual Pipe", 80),
      ],
      topologicalConnections: [],
      selectedNodeIds: [],
      materials: [],
      canvas: toolCanvas,
      snapping: { enabled: false },
      history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
    }),
    executeCommand: params.executeCommand,
    breakHistoryMerge: vi.fn(),
    exportDocument: () => ({ id: "document-1" }),
    restoreDocument: vi.fn(() => true),
    rollbackLatestBatchEntry: vi.fn(() => false),
    canUndoBatch: vi.fn(() => false),
    undoBatch: vi.fn(() => false),
    showHighlights: vi.fn(),
    clearHighlights: vi.fn(),
  };
}

const toolCanvas = {
  sizeMode: "fit" as const,
  fixedSize: { width: 1920, height: 1080 },
  backgroundColor: "#ffffff",
  grid: {
    enabled: true,
    size: 20,
    color: "#d1d5db",
    opacity: 0.5,
    strokeWidth: 1,
  },
};

function connectionPort(
  nodeId: string,
  portId: string,
  name: string,
  role: "inlet" | "outlet" | "bidirectional",
  x: number,
  y: number,
  medium?: string,
  occupied = true,
) {
  return {
    nodeId,
    portId,
    name,
    role,
    category: "process-piping",
    ...(medium === undefined ? {} : { medium }),
    worldPosition: { x, y },
    worldDirection: { x: role === "inlet" ? -1 : 1, y: 0 },
    occupied,
    ...(occupied
      ? { occupiedByConnectionId: nodeId.endsWith("a") ? "connection-a" : "connection-b" }
      : {}),
  };
}

function toolNode(
  id: string,
  name: string,
  x: number,
  connectionPorts?: ReturnType<typeof connectionPort>[],
) {
  return {
    id,
    type: id === "visual-pipe" ? "pipe_path" : "device",
    name,
    visual: {
      x,
      y: 0,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    ...(connectionPorts === undefined ? {} : { connectionPorts }),
    businessData: { dataBindings: [] },
  };
}

describe("EditorToolExecutor motion inspection (catalog v5)", () => {
  function motionPortFixture() {
    const executeCommand = vi.fn<() => EditorToolCommandResult>(() => ({ status: "no-op" }));
    const breakHistoryMerge = vi.fn();
    const showHighlights = vi.fn();
    const clearHighlights = vi.fn();
    const port: EditorToolPort<{ id: string }> = {
      getSnapshot: () => ({
        documentRevision: 4,
        snapshotRevision: 6,
        nodes: [toolNode("pump-1", "循环泵", 10), toolNode("pump-2", "循环泵", 120)],
        selectedNodeIds: [],
        materials: [],
        canvas: {
          sizeMode: "fit",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          grid: { enabled: true, size: 20, color: "#d1d5db", opacity: 0.5, strokeWidth: 1 },
        },
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      motion: {
        inspectNode: (nodeId) =>
          nodeId === "pump-1"
            ? {
                resolvedTarget: {
                  id: "pump-1",
                  name: "循环泵",
                  type: "device",
                  visible: true,
                  materialType: "device",
                },
                parts: [{ kind: "body", available: true, source: "builtin" }],
                effectiveSources: {
                  ownerDevice: { connectionId: "conn-1", deviceId: "dev-1" },
                  inputs: [
                    {
                      slot: "parameter",
                      ruleKind: "rotation",
                      propertyId: "rpm",
                      device: { connectionId: "conn-1", deviceId: "dev-1" },
                      inheritedFromOwner: true,
                      quality: "empty",
                      valueVisible: false,
                      authorizedSummary: "质量：空值（原值未授权，不可见）",
                    },
                  ],
                },
                rules: [
                  {
                    key: '["pump-1","rotation",""]',
                    kind: "rotation",
                    detail: "impeller",
                    enabled: true,
                    status: "error",
                    playback: "degraded",
                  },
                ],
                diagnostics: {
                  available: true,
                  source: "live",
                  mode: "full",
                  paused: false,
                  activeEffects: [],
                  redactedInputCount: 1,
                  styles: [],
                  reasons: [
                    {
                      code: "missing_speed",
                      severity: "warning",
                      message: "运行反馈已命中，但转速输入异常（空值）。",
                      ruleKind: "rotation",
                      slot: "parameter",
                      propertyId: "rpm",
                      issue: "empty",
                    },
                  ],
                  suggestions: [
                    {
                      code: "check_speed_binding",
                      message: "请核对转速字段绑定与数据源读数。",
                      targetSlot: "parameter",
                      propertyId: "rpm",
                    },
                  ],
                },
              }
            : null,
        findRules: () => [
          {
            key: '["pump-1","rotation",""]',
            nodeId: "pump-1",
            nodeName: "循环泵",
            nodeType: "device",
            layer: "0",
            kind: "rotation",
            detail: "impeller",
            enabled: true,
            status: "error",
            playback: "degraded",
            sources: [{ connectionId: "conn-1", deviceId: "dev-1", propertyId: "rpm" }],
            devices: [{ connectionId: "conn-1", deviceId: "dev-1" }],
          },
        ],
        listFields: () => ({
          resolvedTarget: { id: "pump-1", name: "循环泵", type: "device" },
          ownerDevice: { connectionId: "conn-1", deviceId: "dev-1" },
          effectiveSources: [
            {
              device: { connectionId: "conn-1", deviceId: "dev-1" },
              quality: "ok",
              valueVisible: false,
              authorizedSummary: "质量：正常（原值未授权，不可见）",
            },
          ],
          fields: [
            {
              propertyId: "rpm",
              label: "转速",
              source: "data",
              valueType: "number",
              unit: "rpm",
              enumEntries: [],
              device: { connectionId: "conn-1", deviceId: "dev-1" },
              quality: "empty",
              valueVisible: false,
              authorizedSummary: "质量：空值（原值未授权，不可见）",
            },
          ],
          connections: [{ id: "conn-1", name: "冷站", enabled: true }],
        }),
        listTemplates: () => ({
          items: [
            {
              id: "tpl-1",
              version: "1",
              name: "泵模板",
              kind: "template",
              materialType: "device",
              ruleKinds: ["rotation"],
              referenceCount: 1,
              referencedBy: [
                { nodeId: "pump-1", nodeName: "循环泵", version: "1", versionMismatch: false },
              ],
            },
          ],
          missingReferences: [],
        }),
      },
      executeCommand,
      breakHistoryMerge,
      exportDocument: () => ({ id: "doc-1" }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => false),
      canUndoBatch: vi.fn(() => false),
      undoBatch: vi.fn(() => false),
      showHighlights,
      clearHighlights,
    };
    return { port, executeCommand, breakHistoryMerge, showHighlights, clearHighlights };
  }

  it("clarifies duplicate names before inspecting and performs zero writes or history breaks", () => {
    const { port, executeCommand, breakHistoryMerge, showHighlights } = motionPortFixture();
    const executor = createEditorToolExecutor({ port });

    const clarification = executor.execute({
      toolCallId: "inspect-dup",
      name: "motion.inspect",
      arguments: { query: { name: "循环泵" } },
    });
    expect(clarification).toMatchObject({
      name: "motion.inspect",
      status: "needs_clarification",
      data: {
        documentRevision: 4,
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
          { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
        ],
      },
    });
    expect(showHighlights).toHaveBeenCalledTimes(1);

    const inspected = executor.execute({
      toolCallId: "inspect-p1",
      name: "motion.inspect",
      arguments: { targetId: "pump-1" },
    });
    expect(inspected).toMatchObject({
      name: "motion.inspect",
      status: "noop",
      data: {
        documentRevision: 4,
        resolvedTarget: { id: "pump-1" },
        diagnostics: {
          reasons: [expect.objectContaining({ code: "missing_speed" })],
        },
      },
    });
    expect((inspected as { summary: string }).summary).toContain("缺转速");

    expect(
      executor.execute({
        toolCallId: "rules-1",
        name: "motion.rules.find",
        arguments: { query: { propertyId: "rpm" } },
      }),
    ).toMatchObject({ name: "motion.rules.find", status: "noop", data: { total: 1 } });

    expect(
      executor.execute({
        toolCallId: "fields-1",
        name: "motion.fields.list",
        arguments: { targetId: "pump-1", includeConnections: true },
      }),
    ).toMatchObject({
      name: "motion.fields.list",
      status: "noop",
      data: { total: 1, connections: [{ id: "conn-1", name: "冷站", enabled: true }] },
    });

    expect(
      executor.execute({
        toolCallId: "templates-1",
        name: "motion.templates.list",
        arguments: {},
      }),
    ).toMatchObject({ name: "motion.templates.list", status: "noop", data: { total: 1 } });

    expect(executeCommand).not.toHaveBeenCalled();
    expect(breakHistoryMerge).not.toHaveBeenCalled();
  });

  it("rejects ambiguous or incomplete motion.inspect and motion.fields.list queries", () => {
    const { port } = motionPortFixture();
    const executor = createEditorToolExecutor({ port });

    expect(
      executor.execute({
        toolCallId: "inspect-empty",
        name: "motion.inspect",
        arguments: {},
      }),
    ).toMatchObject({
      name: "motion.inspect",
      status: "failed",
      data: { error: { code: "invalid_motion_query" } },
    });

    expect(
      executor.execute({
        toolCallId: "inspect-both",
        name: "motion.inspect",
        arguments: { targetId: "pump-1", query: { name: "循环泵" } },
      }),
    ).toMatchObject({
      name: "motion.inspect",
      status: "failed",
      data: { error: { code: "invalid_motion_query" } },
    });

    expect(
      executor.execute({
        toolCallId: "fields-half-device",
        name: "motion.fields.list",
        arguments: { connectionId: "conn-1" },
      }),
    ).toMatchObject({
      name: "motion.fields.list",
      status: "failed",
      data: { error: { code: "invalid_motion_query" } },
    });

    expect(
      executor.execute({
        toolCallId: "fields-empty",
        name: "motion.fields.list",
        arguments: {},
      }),
    ).toMatchObject({
      name: "motion.fields.list",
      status: "failed",
      data: { error: { code: "invalid_motion_query" } },
    });
  });

  it("executes motion.audit as pure read-only (available even when canWrite is false) and propagates errors", () => {
    const { port, executeCommand, breakHistoryMerge, showHighlights } = motionPortFixture();
    const unavailable = createEditorToolExecutor({ port: { ...port, canWrite: () => false } });
    expect(
      unavailable.execute({
        toolCallId: "audit-unavailable",
        name: "motion.audit",
        arguments: {},
      }),
    ).toMatchObject({
      name: "motion.audit",
      status: "failed",
      data: { error: { code: "motion_audit_unavailable" } },
    });

    const auditPayload = {
      scope: { limit: 50, totalFindings: 0, truncated: false },
      summaryCounts: {
        total: 0,
        error: 0,
        warning: 0,
        affectedNodeCount: 0,
        byCategory: {
          conflict: 0,
          binding: 0,
          static_alternative: 0,
          package_resource: 0,
          performance: 0,
          safety: 0,
          sequence: 0,
          target: 0,
          illustration: 0,
          fallback: 0,
        },
      },
      affectedNodes: [],
      findings: [],
      manager: {
        totalRules: 0,
        enabledRules: 0,
        activeRules: 0,
        disabledRules: 0,
        pendingRules: 0,
        errorRules: 0,
        byKind: {
          rotation: 0,
          styles: 0,
          rangeFill: 0,
          mechanical: 0,
          transform: 0,
          emphasis: 0,
          travel: 0,
          trace: 0,
          events: 0,
          custom: 0,
          flow: 0,
        },
        flaggedRows: [],
      },
      publishCheck: {
        canPublish: true,
        policyModified: false as const,
        activeRuleBudget: 100,
        errorCount: 0,
        warningCount: 0,
        countsByCode: {
          sequence: 0,
          invalid: 0,
          calculation: 0,
          target: 0,
          binding: 0,
          unverified: 0,
          unit: 0,
          fallback: 0,
          staticAlternative: 0,
          illustration: 0,
          performance: 0,
          flash: 0,
          conflict: 0,
        },
      },
      projectPackage: {
        readyForExport: true,
        missingResourceCount: 0,
        missingPartCount: 0,
        missingExtensionCount: 0,
        safetyIssueCount: 0,
        estimatedPayloadBytes: 256,
        packageLimitBytes: 33554432,
        sizeIsEstimate: true,
        preflightItems: [],
      },
      performance: {
        evidenceBasis: "estimated" as const,
        isEstimate: true,
        hasMeasuredFrameTime: false,
        complianceStatus: "unverified_estimate" as const,
        disclaimer: "无帧耗时实测数据：估计结果。",
        measuredMetrics: null,
        staticLoad: {
          nodeCount: 2,
          totalRuleCount: 0,
          enabledRuleCount: 0,
          activeRuleBudget: 100,
          estimatedActiveMotionCount: 0,
          blinkCount: 0,
          heavyEffectCount: 0,
          budgetExceeded: false,
        },
        hotspotNodeIds: [],
      },
      bindingDiagnostics: [],
      privacy: {
        credentialsIncluded: false as const,
        rawValuesRedacted: true,
        redactedInputCount: 0,
        authorizedInputCount: 0,
      },
      readOnlyAudit: {
        mutatedDocument: false as const,
        modifiedPublishPolicy: false as const,
        repairRequiresWriteTool: true as const,
      },
    };

    const audit = vi.fn((input: { targetIds?: readonly string[] }) =>
      input.targetIds?.includes("missing")
        ? {
            ok: false as const,
            status: "failed" as const,
            error: {
              code: "target_not_found",
              message: "未找到指定的审计目标",
              details: { missingTargetIds: ["missing"] },
            },
          }
        : { ok: true as const, summary: "审计通过（无实测估计）", data: auditPayload },
    );

    const executor = createEditorToolExecutor({
      port: {
        ...port,
        canWrite: () => false,
        motion: { ...port.motion!, audit },
      },
    });

    const okResult = executor.execute({
      toolCallId: "audit-ok",
      name: "motion.audit",
      arguments: { limit: 50 },
    });
    expect(okResult).toMatchObject({
      name: "motion.audit",
      status: "noop",
      data: {
        documentRevision: port.getSnapshot().documentRevision,
        performance: { evidenceBasis: "estimated", isEstimate: true },
        readOnlyAudit: {
          mutatedDocument: false,
          modifiedPublishPolicy: false,
          repairRequiresWriteTool: true,
        },
      },
    });

    const errResult = executor.execute({
      toolCallId: "audit-missing",
      name: "motion.audit",
      arguments: { targetIds: ["missing"] },
    });
    expect(errResult).toMatchObject({
      name: "motion.audit",
      status: "failed",
      data: { error: { code: "target_not_found", details: { missingTargetIds: ["missing"] } } },
    });

    expect(executeCommand).not.toHaveBeenCalled();
    expect(breakHistoryMerge).not.toHaveBeenCalled();
    expect(showHighlights).not.toHaveBeenCalled();
  });
});

describe("EditorToolExecutor motion edits and read-only guard (catalog v6)", () => {
  function motionWriteFixture(options?: { canWrite?: boolean }) {
    let revision = 4;
    let writable = options?.canWrite ?? true;
    const executeCommand = vi.fn((command: { kind: string }) => {
      if (command.kind === "motion.rotation.set") {
        revision += 1;
        return {
          status: "changed" as const,
          output: { motion: { targetId: "pump-1", ruleKind: "rotation", templateRef: null } },
        };
      }
      if (command.kind === "motion.style.upsert") {
        return {
          status: "failed" as const,
          reason: "domain",
          message: "unit mismatch",
          domainError: {
            code: "incompatible_motion_unit",
            message: "字段 unit 不兼容",
            details: { propertyId: "temp", actualUnit: "°C" },
          },
        };
      }
      if (command.kind === "motion.preset.apply") {
        revision += 1;
        return {
          status: "changed" as const,
          output: {
            motion: {
              targetId: "pump-1",
              appliedSource: "library:template:tpl-1",
              templateRef: { id: "tpl-1", version: "2" },
            },
          },
        };
      }
      if (command.kind === "motion.rule.delete") {
        revision += 1;
        return {
          status: "changed" as const,
          output: { motion: { targetId: "pump-1", ruleKind: "styles", ruleId: "fault-red" } },
        };
      }
      return { status: "no-op" as const };
    });
    const breakHistoryMerge = vi.fn();
    const canUndoBatch = vi.fn(() => true);
    const undoBatch = vi.fn(() => true);
    const port: EditorToolPort<{ id: string; revision: number }> = {
      getSnapshot: () => ({
        documentRevision: revision,
        snapshotRevision: revision,
        nodes: [toolNode("pump-1", "循环泵", 10)],
        selectedNodeIds: [],
        materials: [],
        canvas: toolCanvas,
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      canWrite: () => writable,
      executeCommand,
      breakHistoryMerge,
      exportDocument: () => ({ id: "doc-1", revision }),
      restoreDocument: vi.fn(() => true),
      rollbackLatestBatchEntry: vi.fn(() => true),
      canUndoBatch,
      undoBatch,
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    };
    return {
      port,
      executor: createEditorToolExecutor({ port }),
      executeCommand,
      breakHistoryMerge,
      canUndoBatch,
      undoBatch,
      setWritable: (next: boolean) => {
        writable = next;
      },
    };
  }

  it("executes motion write tools, surfaces domainError details, and rejects stale revisions", () => {
    const fixture = motionWriteFixture();

    const changed = fixture.executor.execute(
      {
        toolCallId: "rot-1",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "create",
          rule: { enabled: true, direction: "clockwise", rpm: 30, pivotX: 50, pivotY: 50 },
          expectedRevision: 4,
          fencingToken: 1,
        },
      },
      { batchId: "batch-1" },
    );
    expect(changed).toMatchObject({
      name: "motion.rotation.set",
      status: "changed",
      data: {
        previousDocumentRevision: 4,
        documentRevision: 5,
        targetId: "pump-1",
        ruleKind: "rotation",
        templateRef: null,
      },
    });

    const stale = fixture.executor.execute(
      {
        toolCallId: "rot-stale",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "update",
          rule: { rpm: 40 },
          expectedRevision: 4,
          fencingToken: 1,
        },
      },
      { batchId: "batch-1" },
    );
    expect(stale).toMatchObject({
      status: "revision_conflict",
      data: { documentRevision: 5, error: { code: "stale_revision" } },
    });

    const domainFailure = fixture.executor.execute(
      {
        toolCallId: "style-fail",
        name: "motion.style.upsert",
        arguments: {
          targetId: "pump-1",
          rule: {
            id: "fault-red",
            name: "故障红",
            priority: 100,
            enabled: true,
            propertyId: "temp",
          },
          expectedRevision: 5,
          fencingToken: 1,
        },
      },
      { batchId: "batch-1" },
    );
    expect(domainFailure).toMatchObject({
      status: "failed",
      data: {
        documentRevision: 5,
        error: {
          code: "incompatible_motion_unit",
          details: { propertyId: "temp", actualUnit: "°C" },
        },
      },
    });

    const preset = fixture.executor.execute(
      {
        toolCallId: "preset-1",
        name: "motion.preset.apply",
        arguments: {
          targetId: "pump-1",
          source: { kind: "library", entryId: "tpl-1" },
          expectedRevision: 5,
          fencingToken: 1,
        },
      },
      { batchId: "batch-1" },
    );
    expect(preset).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 5,
        documentRevision: 6,
        appliedSource: "library:template:tpl-1",
        templateRef: { id: "tpl-1", version: "2" },
      },
    });

    const deleted = fixture.executor.execute(
      {
        toolCallId: "del-1",
        name: "motion.rule.delete",
        arguments: {
          targetId: "pump-1",
          ruleKind: "styles",
          ruleId: "fault-red",
          expectedRevision: 6,
          fencingToken: 1,
        },
      },
      { batchId: "batch-1" },
    );
    expect(deleted).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 6,
        documentRevision: 7,
        ruleKind: "styles",
        ruleId: "fault-red",
      },
    });
  });

  it("rejects persistent writes and disables batch undo when canWrite returns false", () => {
    const fixture = motionWriteFixture({ canWrite: false });

    const rejected = fixture.executor.execute(
      {
        toolCallId: "ro-rot",
        name: "motion.rotation.set",
        arguments: {
          targetId: "pump-1",
          operation: "create",
          rule: { enabled: true, direction: "clockwise", rpm: 30, pivotX: 50, pivotY: 50 },
          expectedRevision: 4,
          fencingToken: 1,
        },
      },
      { batchId: "batch-ro" },
    );
    expect(rejected).toMatchObject({
      status: "rejected",
      data: { documentRevision: 4, error: { code: "read_only_mode" } },
    });
    expect(fixture.breakHistoryMerge).not.toHaveBeenCalled();
    expect(fixture.executeCommand).not.toHaveBeenCalled();
    expect(fixture.executor.canUndoBatch?.("batch-ro")).toBe(false);
    expect(fixture.executor.undoBatch?.("batch-ro")).toBe(false);
    expect(fixture.canUndoBatch).not.toHaveBeenCalled();
    expect(fixture.undoBatch).not.toHaveBeenCalled();
  });

  it("supports catalog v7 motion.batch.preview (even in read-only mode), motion.preset.save, and motion.batch.apply", () => {
    let revision = 8;
    let writable = false;
    const previewBatch = vi.fn(() => ({
      ok: true as const,
      summary: "预检 2 台：1 台兼容，1 台待修复。",
      data: {
        source: {
          kind: "library" as const,
          entryId: "preset-1",
          entryName: "标准水泵",
          entryKind: "preset" as const,
          version: "v1",
          mode: "adapt" as const,
          merge: "append" as const,
        },
        compatible: [
          {
            targetId: "pump-1",
            targetName: "循环泵 1",
            nodeType: "pump",
            device: { connectionId: "conn-1", deviceId: "dev-1" },
            adaptedInputs: [],
            referenceChange: { before: null, after: null, change: "none" as const },
          },
        ],
        needsRepair: [
          {
            targetId: "pump-2",
            targetName: "循环泵 2",
            nodeType: "pump",
            device: { connectionId: "conn-1", deviceId: "dev-2" },
            issues: [{ code: "missing" as const, detail: "rpm", message: "缺 rpm" }],
            repairHint: "请补齐 rpm 或重映射。",
            referenceChange: { before: null, after: null, change: "none" as const },
          },
        ],
        compatibleTargetIds: ["pump-1"],
        needsRepairTargetIds: ["pump-2"],
        counts: { requested: 2, compatible: 1, needsRepair: 1 },
        referenceChanges: {
          attached: 0,
          updated: 0,
          detached: 0,
          replaced: 0,
          unchanged: 2,
          skippedConflict: 0,
          localFields: ["rpm"],
          externalReferences: [],
          connectionIds: ["conn-1"],
        },
        impact: {
          affectedObjectCount: 1,
          documentObjectCount: 2,
          documentFraction: 0.5,
          requiresApproval: false,
          approvalReasons: [],
        },
      },
    }));
    const executeCommand = vi.fn((command: { kind: string }) => {
      if (command.kind === "motion.preset.save") {
        revision += 1;
        return {
          status: "changed" as const,
          output: {
            motionPresetSave: {
              sourceNodeId: "pump-src",
              entryId: "preset-1",
              version: "v1",
              name: "标准水泵",
              kind: "preset" as const,
              templateRef: null,
            },
          },
        };
      }
      if (command.kind === "motion.batch.apply") {
        revision += 1;
        return {
          status: "changed" as const,
          output: {
            motionBatchApply: {
              appliedTargetIds: ["pump-1"],
              appliedCount: 1,
              sourceKind: "library" as const,
              entryId: "preset-1",
              entryVersion: "v1",
              referenceChanges: {
                attached: 0,
                updated: 0,
                detached: 0,
                replaced: 0,
                unchanged: 1,
                skippedConflict: 0,
              },
            },
          },
        };
      }
      return { status: "no-op" as const };
    });
    const port: EditorToolPort<{ revision: number }> = {
      getSnapshot: () => ({
        documentRevision: revision,
        snapshotRevision: revision,
        nodes: [toolNode("pump-1", "循环泵 1", 10), toolNode("pump-2", "循环泵 2", 120)],
        selectedNodeIds: ["pump-1"],
        materials: [],
        canvas: toolCanvas,
        snapping: { enabled: false },
        history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
      }),
      canWrite: () => writable,
      motion: {
        inspectNode: () => null,
        findRules: () => [],
        listFields: () => ({ effectiveSources: [], fields: [] }),
        listTemplates: () => ({ items: [], missingReferences: [] }),
        previewBatch,
      },
      executeCommand,
      breakHistoryMerge: vi.fn(),
      exportDocument: () => ({ revision }),
      restoreDocument: () => true,
      rollbackLatestBatchEntry: () => true,
      canUndoBatch: () => true,
      undoBatch: () => true,
      showHighlights: vi.fn(),
      clearHighlights: vi.fn(),
    };
    const executor = createEditorToolExecutor({ port });

    // Read-only preview succeeds even when canWrite() is false
    expect(
      executor.execute({
        toolCallId: "preview-ro",
        name: "motion.batch.preview",
        arguments: {
          source: { kind: "library", entryId: "preset-1" },
          targetIds: ["pump-1", "pump-2"],
        },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision: 8,
        compatibleTargetIds: ["pump-1"],
        needsRepairTargetIds: ["pump-2"],
      },
    });
    expect(previewBatch).toHaveBeenCalledWith(
      expect.objectContaining({ selectedNodeIds: ["pump-1"] }),
    );

    // Preset save & batch apply rejected in read-only mode
    expect(
      executor.execute(
        {
          toolCallId: "save-ro",
          name: "motion.preset.save",
          arguments: {
            sourceNodeId: "pump-src",
            name: "标准水泵",
            kind: "preset",
            expectedRevision: 8,
            fencingToken: 1,
          },
        },
        { batchId: "b-ro" },
      ),
    ).toMatchObject({ status: "rejected", data: { error: { code: "read_only_mode" } } });

    // Writable mode executes preset save + batch apply
    writable = true;
    expect(
      executor.execute(
        {
          toolCallId: "save-ok",
          name: "motion.preset.save",
          arguments: {
            sourceNodeId: "pump-src",
            name: "标准水泵",
            kind: "preset",
            expectedRevision: 8,
            fencingToken: 1,
          },
        },
        { batchId: "b-ok" },
      ),
    ).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 8,
        documentRevision: 9,
        entryId: "preset-1",
        kind: "preset",
      },
    });

    expect(
      executor.execute(
        {
          toolCallId: "batch-ok",
          name: "motion.batch.apply",
          arguments: {
            source: { kind: "library", entryId: "preset-1" },
            targetIds: ["pump-1"],
            expectedRevision: 9,
            fencingToken: 1,
          },
        },
        { batchId: "b-ok" },
      ),
    ).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: 9,
        documentRevision: 10,
        appliedTargetIds: ["pump-1"],
        appliedCount: 1,
      },
    });
  });

  it("supports catalog v8 motion.scenario.preview (even in read-only mode), motion.sequence.apply, and motion.scenario.save", () => {
    let revision = 3;
    let writable = false;
    const marker = {
      isSimulated: true as const,
      source: "artificial_inputs" as const,
      canvasPurpose: "training" as const,
      liveSnapshotIncluded: false as const,
      deviceControlAllowed: false as const,
      label: "模拟演示（仅人工输入，不保存现场快照、不控制设备）",
    };
    const previewScenario = vi.fn(() => ({
      ok: true as const,
      summary: "序列预检通过。",
      data: {
        kind: "sequence" as const,
        valid: true,
        simulationMarker: marker,
        issues: [],
        durationMs: 800,
        openEnded: false,
        affectedNodeIds: ["pump-1"],
        sequenceTimeline: [
          {
            targetId: "pump-1",
            targetName: "泵 1",
            startAt: 0,
            endAt: 800,
            duration: 800,
            cycles: 1,
            waiting: false,
          },
        ],
        waitingSignals: { conditions: [], events: [] },
        impact: {
          affectedObjectCount: 1,
          documentObjectCount: 4,
          documentFraction: 0.25,
          requiresApproval: false,
          approvalReasons: [],
        },
      },
    }));

    const executeCommand = vi.fn<(command: EditorToolCommand) => EditorToolCommandResult>(
      (command) => {
        if (command.kind === "motion.sequence.apply") {
          revision += 1;
          return {
            status: "changed" as const,
            output: {
              motionSequenceApply: {
                simulationMarker: marker,
                appliedTargetIds: ["pump-1"],
                clearedTargetIds: [],
                stepCount: 1,
                durationMs: 800,
                openEnded: false,
                timeline: [],
                waitingSignals: { conditions: [], events: [] },
                warnings: [],
              },
            },
          };
        }
        if (command.kind === "motion.scenario.save") {
          revision += 1;
          return {
            status: "changed" as const,
            output: {
              motionScenarioSave: {
                simulationMarker: marker,
                name: command.name,
                overwroteExisting: Boolean(command.overwriteExisting),
                frameCount: command.frames.length,
                durationMs: 1000,
                affectedNodeIds: ["pump-1"],
                timeline: [],
              },
            },
          };
        }
        return { status: "no-op" as const };
      },
    );

    const executor = createEditorToolExecutor({
      port: {
        getSnapshot: () => ({
          documentRevision: revision,
          snapshotRevision: revision,
          nodes: [],
          selectedNodeIds: [],
          materials: [],
          canvas: {
            sizeMode: "fixed",
            fixedSize: { width: 1200, height: 800 },
            backgroundColor: "#fff",
            grid: { enabled: true, size: 20, color: "#eee", opacity: 0.5, strokeWidth: 1 },
          },
          snapping: { enabled: true },
          history: { canUndo: false, canRedo: false, undoTarget: null, redoTarget: null },
        }),
        canWrite: () => writable,
        motion: {
          inspectNode: () => null,
          findRules: () => [],
          listFields: () => ({ effectiveSources: [], fields: [] }),
          listTemplates: () => ({ items: [], missingReferences: [] }),
          previewScenario,
        },
        executeCommand,
        breakHistoryMerge: vi.fn(),
        exportDocument: () => ({}),
        restoreDocument: () => true,
        rollbackLatestBatchEntry: () => true,
        canUndoBatch: () => false,
        undoBatch: () => false,
        showHighlights: vi.fn(),
        clearHighlights: vi.fn(),
      },
    });

    const step = {
      targetId: "pump-1",
      duration: 800,
      inputs: [
        { connectionId: "s", deviceId: "p", propertyId: "t", kind: "number" as const, value: 1 },
      ],
    };

    // Read-only allows preview, rejects writes
    expect(
      executor.execute({
        toolCallId: "scn-prev-ro",
        name: "motion.scenario.preview",
        arguments: { plan: { kind: "sequence", steps: [step] } },
      }),
    ).toMatchObject({ name: "motion.scenario.preview", status: "noop", data: { valid: true } });
    expect(previewScenario).toHaveBeenCalledTimes(1);

    expect(
      executor.execute(
        {
          toolCallId: "seq-ro",
          name: "motion.sequence.apply",
          arguments: { steps: [step], expectedRevision: 3, fencingToken: 1 },
        },
        { batchId: "b-ro" },
      ),
    ).toMatchObject({ status: "rejected", data: { error: { code: "read_only_mode" } } });

    expect(
      executor.execute(
        {
          toolCallId: "scn-ro",
          name: "motion.scenario.save",
          arguments: {
            name: "fault-demo",
            frames: [{ at: 0, inputs: step.inputs }],
            expectedRevision: 3,
            fencingToken: 1,
          },
        },
        { batchId: "b-ro" },
      ),
    ).toMatchObject({ status: "rejected", data: { error: { code: "read_only_mode" } } });

    writable = true;
    expect(
      executor.execute(
        {
          toolCallId: "seq-ok",
          name: "motion.sequence.apply",
          arguments: { steps: [step], expectedRevision: 3, fencingToken: 1 },
        },
        { batchId: "b-ok" },
      ),
    ).toMatchObject({
      status: "changed",
      data: { previousDocumentRevision: 3, documentRevision: 4, appliedTargetIds: ["pump-1"] },
    });

    expect(
      executor.execute(
        {
          toolCallId: "scn-ok",
          name: "motion.scenario.save",
          arguments: {
            name: "fault-demo",
            frames: [{ at: 0, inputs: step.inputs }],
            expectedRevision: 4,
            fencingToken: 1,
          },
        },
        { batchId: "b-ok" },
      ),
    ).toMatchObject({
      status: "changed",
      data: { previousDocumentRevision: 4, documentRevision: 5, name: "fault-demo" },
    });

    // no-op returns noop (not incomplete error) when port returns no-op with output
    executeCommand.mockImplementationOnce(() => ({
      status: "no-op" as const,
      output: {
        motionSequenceApply: {
          simulationMarker: marker,
          appliedTargetIds: ["pump-1"],
          clearedTargetIds: [],
          stepCount: 1,
          durationMs: 800,
          openEnded: false,
          timeline: [],
          waitingSignals: { conditions: [], events: [] },
          warnings: [],
        },
      },
    }));
    expect(
      executor.execute(
        {
          toolCallId: "seq-noop",
          name: "motion.sequence.apply",
          arguments: { steps: [step], expectedRevision: 5, fencingToken: 1 },
        },
        { batchId: "b-noop" },
      ),
    ).toMatchObject({
      status: "noop",
      data: { previousDocumentRevision: 5, documentRevision: 5, appliedTargetIds: ["pump-1"] },
    });
  });
});
