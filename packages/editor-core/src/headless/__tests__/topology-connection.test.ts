import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { describe, expect, it, vi } from "vitest";

import {
  createReuseSequenceCommand,
  createDeleteNodesCommand,
  createUpdatePipeStyleCommand,
  collectRequiredBindingSources,
  resolvePipeFlowVelocity,
  createHeadlessEditor,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createRerouteConnectionCommand,
  createTopologyConnectionCommand,
  createTransformNodesCommand,
  EditorSchemaVersion,
  parseEditorDocumentJson,
  type EditorDocument,
  type NodeInstance,
} from "../../index";

function buildDevice(params: {
  id: string;
  x: number;
  role: "inlet" | "outlet";
  portId: string;
  outwardX: number;
}): NodeInstance {
  return {
    id: params.id,
    type: "rect",
    name: params.id,
    visual: {
      x: params.x,
      y: 0,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    connectionPorts: [
      {
        id: params.portId,
        name: params.portId,
        role: params.role,
        category: "process-piping",
        medium: "water",
        position: { x: params.role === "outlet" ? 1 : 0, y: 0.5 },
        outward: { x: params.outwardX, y: 0 },
      },
    ],
    businessData: { dataBindings: [] },
  };
}

function buildDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 400, height: 240 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [
      buildDevice({ id: "pump", x: 0, role: "outlet", portId: "discharge", outwardX: 1 }),
      buildDevice({ id: "tank", x: 160, role: "inlet", portId: "inlet", outwardX: -1 }),
    ],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

function buildVisualPipe(id = "visual-pipe"): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: "Visual pipe",
    visual: {
      x: 40,
      y: 16,
      width: 120,
      height: 8,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 4 },
        { x: 120, y: 4 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: { dataBindings: [] },
  };
}

function buildObstacle(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
): NodeInstance {
  const node = buildDevice({ id, x, role: "inlet", portId: "unused", outwardX: -1 });
  node.visual.y = y;
  node.visual.width = width;
  node.visual.height = height;
  delete node.connectionPorts;
  return node;
}

function buildConnectedDocument(
  waypoint: { id: string; position: { x: number; y: number } } = {
    id: "waypoint-1",
    position: { x: 100, y: 60 },
  },
): EditorDocument {
  const editor = createHeadlessEditor({ initialDocument: buildDocument() });
  const result = editor.execute(
    createTopologyConnectionCommand({
      source: { nodeId: "pump", portId: "discharge" },
      target: { nodeId: "tank", portId: "inlet" },
      routeMode: "free",
      waypoints: [waypoint],
    }),
  );
  if (result.status !== "changed") throw new Error("Expected connected document fixture");
  return editor.exportDocument();
}

function buildMultiConnectedDocument(
  options: { blockSecondMovedPort?: boolean } = {},
): EditorDocument {
  const document = buildDocument();
  if (options.blockSecondMovedPort) {
    document.nodes[0]!.connectionPorts![0]!.position.y = 0.25;
  }
  document.nodes[0]!.connectionPorts!.push({
    id: "drain",
    name: "drain",
    role: "outlet",
    category: "process-piping",
    medium: "water",
    position: { x: 1, y: 0.75 },
    outward: { x: 1, y: 0 },
  });
  const secondTank = buildDevice({
    id: "tank-2",
    x: 160,
    role: "inlet",
    portId: "inlet",
    outwardX: -1,
  });
  secondTank.visual.y = 120;
  document.nodes.push(secondTank);
  if (options.blockSecondMovedPort) {
    document.nodes.push(buildObstacle("blocker", 79, 29, 2, 2));
  }
  const editor = createHeadlessEditor({ initialDocument: document });
  for (const [sourcePortId, targetNodeId] of [
    ["discharge", "tank"],
    ["drain", "tank-2"],
  ] as const) {
    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: sourcePortId },
        target: { nodeId: targetNodeId, portId: "inlet" },
        routeMode: "free",
      }),
    );
    if (result.status !== "changed") throw new Error("Expected multi-connected fixture");
  }
  return editor.exportDocument();
}

function routeWorldStart(document: EditorDocument, routeNodeId: string): { x: number; y: number } {
  const route = document.nodes.find((node) => node.id === routeNodeId);
  if (route?.geometryData?.kind !== "connection_route") {
    throw new Error(`Expected connection route ${routeNodeId}`);
  }
  return {
    x: route.visual.x + route.geometryData.points[0]!.x,
    y: route.visual.y + route.geometryData.points[0]!.y,
  };
}

function addReconnectTarget(document: EditorDocument): void {
  document.nodes.push(
    buildDevice({ id: "tank-2", x: 240, role: "inlet", portId: "inlet", outwardX: -1 }),
  );
}

describe("topology connection through HeadlessEditor", () => {
  it.each([true, false])(
    "reuses only grouped steps with complete topology (route member %s)",
    (includeRoute) => {
      const doc = buildMultiConnectedDocument();
      const { source, target, routeNodeId } = doc.topologicalConnections[0]!;
      const members = [source.nodeId, includeRoute ? routeNodeId : target.nodeId];
      for (const node of doc.nodes) {
        if (![source.nodeId, target.nodeId, routeNodeId].includes(node.id)) continue;
        node.sequence = {
          groups: [members.includes(node.id) ? "demo" : "other"],
          duration: 100,
          inputs: [
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "t",
              kind: "number",
              value: 1,
            },
          ],
        };
      }
      const external = includeRoute ? target.nodeId : routeNodeId;
      Object.assign(doc.nodes.find((n) => n.id === source.nodeId)!.sequence!, {
        after: external,
        relation: "finish",
      });
      const editor = createHeadlessEditor({ initialDocument: doc });
      editor.execute(createReuseSequenceCommand(doc, "demo"));
      const saved = editor.exportDocument();
      const copies = saved.nodes.filter((n) => !doc.nodes.some((orig) => orig.id === n.id));
      expect(copies).toHaveLength(3);
      expect(copies.some((n) => n.sequence?.after === external)).toBe(true);
      expect(copies.filter((n) => n.sequence)).toHaveLength(2);
      expect(!!copies.find((n) => n.type === "connection_route")?.sequence).toBe(includeRoute);
    },
  );
  it("cascades route and endpoint deletion with complete affected IDs through history", () => {
    const connected = buildMultiConnectedDocument();
    const [firstConnection, secondConnection] = connected.topologicalConnections;
    if (!firstConnection || !secondConnection) throw new Error("Expected connected fixtures");
    const editor = createHeadlessEditor({ initialDocument: connected });

    editor.setSelectedNodeIds([firstConnection.routeNodeId]);
    expect(
      editor.execute(createDeleteNodesCommand({ targetIds: [firstConnection.routeNodeId] })),
    ).toEqual({
      status: "changed",
      output: {
        nodeIds: [firstConnection.routeNodeId],
        connectionIds: [firstConnection.id],
        routeNodeIds: [firstConnection.routeNodeId],
      },
    });
    expect(editor.exportDocument().topologicalConnections).toEqual([secondConnection]);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);

    const afterRouteDelete = editor.exportDocument();
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(connected);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(afterRouteDelete);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.execute(createDeleteNodesCommand({ targetIds: ["pump"] }))).toEqual({
      status: "changed",
      output: {
        nodeIds: ["pump", firstConnection.routeNodeId, secondConnection.routeNodeId],
        connectionIds: [firstConnection.id, secondConnection.id],
        routeNodeIds: [firstConnection.routeNodeId, secondConnection.routeNodeId],
      },
    });
    expect(editor.exportDocument()).toMatchObject({
      topologicalConnections: [],
      nodes: [{ id: "tank" }, { id: "tank-2" }],
    });
  });

  it("copies only internal topology and remaps a detached subgraph through paste history", () => {
    const connected = buildConnectedDocument();
    const originalConnection = connected.topologicalConnections[0]!;
    const originalRoute = connected.nodes.find(
      (node) => node.id === originalConnection.routeNodeId,
    )!;
    const editor = createHeadlessEditor({ initialDocument: connected });

    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    expect(editor.getSnapshot().session.clipboard.topologicalConnections).toEqual([]);
    expect(editor.pasteClipboard().status).toBe("changed");
    expect(editor.exportDocument().topologicalConnections).toEqual([originalConnection]);
    expect(editor.undo()).toEqual({ status: "changed" });

    editor.setSelectedNodeIds(["pump", "tank"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    expect(editor.getSnapshot().session.clipboard).toMatchObject({
      pasteCount: 0,
      topologicalConnections: [originalConnection],
    });

    const listener = vi.fn();
    editor.subscribe(listener);
    const result = editor.pasteClipboard();
    expect(result.status).toBe("changed");
    if (result.status !== "changed") throw new Error("Expected changed paste");
    expect(result.output).toMatchObject({ connectionIds: [expect.any(String)] });
    expect(result.output?.nodeIds).toHaveLength(3);
    expect(result.output?.routeNodeIds).toHaveLength(1);
    expect(result.selectionHint?.nodeIds).toEqual(result.output?.nodeIds);

    const pasted = editor.exportDocument();
    const copiedConnection = pasted.topologicalConnections.find(
      (connection) => connection.id !== originalConnection.id,
    )!;
    const copiedRoute = pasted.nodes.find((node) => node.id === copiedConnection.routeNodeId)!;
    expect(copiedConnection).toMatchObject({
      id: result.output?.connectionIds[0],
      routeNodeId: result.output?.routeNodeIds[0],
      source: { portId: originalConnection.source.portId },
      target: { portId: originalConnection.target.portId },
    });
    expect([copiedConnection.source.nodeId, copiedConnection.target.nodeId]).not.toContain("pump");
    expect([copiedConnection.source.nodeId, copiedConnection.target.nodeId]).not.toContain("tank");
    const originalSource = connected.nodes.find(
      (node) => node.id === originalConnection.source.nodeId,
    )!;
    const originalTarget = connected.nodes.find(
      (node) => node.id === originalConnection.target.nodeId,
    )!;
    const copiedSource = pasted.nodes.find((node) => node.id === copiedConnection.source.nodeId)!;
    const copiedTarget = pasted.nodes.find((node) => node.id === copiedConnection.target.nodeId)!;
    expect(copiedSource.id).not.toBe(originalSource.id);
    expect(copiedTarget.id).not.toBe(originalTarget.id);
    expect(copiedSource.connectionPorts).toEqual(originalSource.connectionPorts);
    expect(copiedTarget.connectionPorts).toEqual(originalTarget.connectionPorts);
    expect(copiedRoute.geometryData).toMatchObject({
      kind: "connection_route",
      connectionId: copiedConnection.id,
      waypoints: [
        {
          id: expect.not.stringMatching(/^waypoint-1$/),
          position: { x: 124, y: 84 },
        },
      ],
    });
    expect(copiedRoute.visual).toMatchObject({
      x: originalRoute.visual.x + 24,
      y: originalRoute.visual.y + 24,
    });
    expect(editor.getSnapshot()).toMatchObject({ documentRevision: 3, revision: 7 });
    expect(listener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(connected);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(pasted);
  });

  it("reroutes a connected device transform in one undoable document change", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildConnectedDocument({
        id: "waypoint-1",
        position: { x: 100, y: 100 },
      }),
    });
    const before = editor.exportDocument();
    const connectionBefore = before.topologicalConnections[0]!;
    const routeBefore = before.nodes.find((node) => node.id === connectionBefore.routeNodeId)!;
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);

    expect(
      editor.execute(
        createTransformNodesCommand([{ id: "pump", patch: { x: 20, y: 10, rotation: 37 } }]),
      ),
    ).toEqual({ status: "changed" });

    const after = editor.exportDocument();
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);
    const routeAfter = after.nodes.find((node) => node.id === connectionBefore.routeNodeId)!;
    expect(routeAfter.id).toBe(routeBefore.id);
    expect(routeAfter.geometryData).toMatchObject({
      kind: "connection_route",
      connectionId: connectionBefore.id,
      mode: "free",
      waypoints: [{ id: "waypoint-1", position: { x: 100, y: 100 } }],
    });
    if (routeAfter.geometryData?.kind !== "connection_route") {
      throw new Error("Expected transformed connection route");
    }
    expect(routeAfter.visual.x + routeAfter.geometryData.points[0]!.x).toBeCloseTo(39.9091, 4);
    expect(routeAfter.visual.y + routeAfter.geometryData.points[0]!.y).toBeCloseTo(50.04531, 4);
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(documentListener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("reroutes a mirrored connected device through its projected port pose", () => {
    const editor = createHeadlessEditor({ initialDocument: buildConnectedDocument() });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;

    expect(
      editor.execute(createTransformNodesCommand([{ id: "pump", patch: { scaleX: -1 } }])),
    ).toEqual({ status: "changed" });

    const after = editor.exportDocument();
    expect(after.nodes.find((node) => node.id === "pump")?.visual.scaleX).toBe(-1);
    const route = after.nodes.find((node) => node.id === connection.routeNodeId)!;
    if (route.geometryData?.kind !== "connection_route") {
      throw new Error("Expected mirrored connection route");
    }
    expect(route.visual.x + route.geometryData.points[0]!.x).toBeCloseTo(-40);
    expect(route.visual.y + route.geometryData.points[0]!.y).toBeCloseTo(20);
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("reroutes a resized connected device through its projected port pose", () => {
    const editor = createHeadlessEditor({ initialDocument: buildConnectedDocument() });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;

    expect(
      editor.execute(
        createTransformNodesCommand([{ id: "pump", patch: { width: 80, height: 60 } }]),
      ),
    ).toEqual({ status: "changed" });

    const after = editor.exportDocument();
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);
    expect(routeWorldStart(after, connection.routeNodeId)).toEqual({ x: 80, y: 30 });
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("reroutes every connection of a moved device in one history entry", () => {
    const editor = createHeadlessEditor({ initialDocument: buildMultiConnectedDocument() });
    const before = editor.exportDocument();
    const routeNodeIds = before.topologicalConnections.map((connection) => connection.routeNodeId);

    expect(
      editor.execute(createMoveNodesCommand([{ id: "pump", patch: { x: 20, y: 20 } }])),
    ).toEqual({ status: "changed" });

    const after = editor.exportDocument();
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);
    expect(after.topologicalConnections.map((connection) => connection.routeNodeId)).toEqual(
      routeNodeIds,
    );
    expect(routeWorldStart(after, routeNodeIds[0]!)).toEqual({ x: 60, y: 40 });
    expect(routeWorldStart(after, routeNodeIds[1]!)).toEqual({ x: 60, y: 50 });
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.undo()).toEqual({ status: "no-op" });
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("rolls back a multi-connection move when one transformed route is blocked", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildMultiConnectedDocument({ blockSecondMovedPort: true }),
    });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    expect(
      editor.execute(createMoveNodesCommand([{ id: "pump", patch: { x: 40 } }])),
    ).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: {
        code: "route_not_found",
        details: { blockingObstacleIds: ["blocker"] },
      },
    });

    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 0,
      capabilities: { canUndo: false, canRedo: false },
    });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("reroutes a connected device moved by a spatial geometry command", () => {
    const editor = createHeadlessEditor({ initialDocument: buildConnectedDocument() });
    const connection = editor.getSnapshot().document.topologicalConnections[0]!;

    expect(editor.execute(createNudgeNodesCommand(["pump"], { dx: 5, dy: -5 }))).toEqual({
      status: "changed",
    });

    expect(routeWorldStart(editor.exportDocument(), connection.routeNodeId)).toEqual({
      x: 45,
      y: 15,
    });
  });

  it("creates one connection and its canonical route in one history entry", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000101")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000102");
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
      }),
    );

    expect(result).toEqual({
      status: "changed",
      output: {
        connectionId: "00000000-0000-4000-8000-000000000101",
        routeNodeId: "00000000-0000-4000-8000-000000000102",
        affectedNodeIds: ["pump", "tank", "00000000-0000-4000-8000-000000000102"],
        affectedConnectionIds: ["00000000-0000-4000-8000-000000000101"],
        affectedRouteNodeIds: ["00000000-0000-4000-8000-000000000102"],
      },
      selectionHint: {
        kind: "replace",
        nodeIds: ["00000000-0000-4000-8000-000000000102"],
      },
    });
    const snapshot = editor.getSnapshot();
    expect(snapshot).toMatchObject({
      revision: 1,
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
      session: { selectedNodeIds: ["00000000-0000-4000-8000-000000000102"] },
    });
    expect(snapshot.document.topologicalConnections).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000101",
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
        routeNodeId: "00000000-0000-4000-8000-000000000102",
      },
    ]);
    expect(snapshot.document.nodes[2]).toMatchObject({
      id: "00000000-0000-4000-8000-000000000102",
      type: "connection_route",
      geometryData: {
        kind: "connection_route",
        connectionId: "00000000-0000-4000-8000-000000000101",
        mode: "orthogonal",
        waypoints: [],
        clearance: 8,
        leadLength: 16,
      },
    });
    expect(snapshot.document.nodes[2]?.geometryData?.points).toEqual([
      { x: 0, y: 4 },
      { x: 16, y: 4 },
      { x: 104, y: 4 },
      { x: 120, y: 4 },
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(documentListener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.topologicalConnections).toEqual([]);
    expect(editor.getSnapshot().document.nodes).toHaveLength(2);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);

    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.topologicalConnections).toHaveLength(1);
    expect(editor.getSnapshot().document.nodes).toHaveLength(3);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([
      "00000000-0000-4000-8000-000000000102",
    ]);
    const afterRedo = editor.getSnapshot();
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({ status: "failed", domainError: { code: "port_occupied" } });
    expect(editor.getSnapshot()).toBe(afterRedo);
  });

  it("promotes one resolved visual pipe into topology and a route in one history entry", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000201")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000202");
    const document = buildDocument();
    document.nodes.push(buildVisualPipe());
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.exportDocument();
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);

    const result = editor.execute(
      createPromoteVisualConnectionCommand({
        visualPipeNodeId: "visual-pipe",
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
        routeMode: "free",
        waypoints: [{ id: "explicit-waypoint", position: { x: 100, y: 60 } }],
      }),
    );

    expect(result).toEqual({
      status: "changed",
      output: {
        visualPipeNodeId: "visual-pipe",
        connectionId: "00000000-0000-4000-8000-000000000201",
        routeNodeId: "00000000-0000-4000-8000-000000000202",
        affectedNodeIds: ["visual-pipe", "pump", "tank", "00000000-0000-4000-8000-000000000202"],
        affectedConnectionIds: ["00000000-0000-4000-8000-000000000201"],
        affectedRouteNodeIds: ["00000000-0000-4000-8000-000000000202"],
        removedNodeIds: ["visual-pipe"],
      },
      selectionHint: {
        kind: "replace",
        nodeIds: ["00000000-0000-4000-8000-000000000202"],
      },
    });

    const after = editor.exportDocument();
    expect(after.nodes.some((node) => node.id === "visual-pipe")).toBe(false);
    expect(after.topologicalConnections).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000201",
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
        routeNodeId: "00000000-0000-4000-8000-000000000202",
      },
    ]);
    expect(
      after.nodes.find((node) => node.id === "00000000-0000-4000-8000-000000000202"),
    ).toMatchObject({
      type: "connection_route",
      geometryData: {
        kind: "connection_route",
        connectionId: "00000000-0000-4000-8000-000000000201",
        mode: "free",
        waypoints: [{ id: "explicit-waypoint", position: { x: 100, y: 60 } }],
      },
    });
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(documentListener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.undo()).toEqual({ status: "no-op" });
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it.each([
    ["missing visual pipe", "missing-pipe", "visual_pipe_not_found"],
    ["non-pipe target", "pump", "visual_pipe_not_found"],
  ] as const)("rejects promotion for a %s without changing state", (_label, pipeId, code) => {
    const document = buildDocument();
    document.nodes.push(buildVisualPipe());
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createPromoteVisualConnectionCommand({
          visualPipeNodeId: pipeId,
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({ status: "failed", domainError: { code } });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("keeps the visual pipe when promotion routing fails", () => {
    const document = buildDocument();
    document.nodes.push(buildVisualPipe(), buildObstacle("blocker", 44, 0, 8, 40));
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createPromoteVisualConnectionCommand({
          visualPipeNodeId: "visual-pipe",
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: "route_not_found" },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("returns endpoint_not_found without changing any observable state", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "missing", portId: "inlet" },
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: {
        code: "endpoint_not_found",
        details: { endpoint: "target", nodeId: "missing", portId: "inlet" },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toMatchObject({
      selectedNodeIds: ["pump"],
      clipboard: { pasteCount: 0 },
    });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it.each([
    [
      "invalid source direction",
      (document: EditorDocument) => {
        document.nodes[0]!.connectionPorts![0]!.role = "inlet";
      },
      "invalid_port_direction",
    ],
    [
      "incompatible category",
      (document: EditorDocument) => {
        document.nodes[1]!.connectionPorts![0]!.category = "compressed-air";
      },
      "incompatible_connection_category",
    ],
    [
      "matching unsupported category",
      (document: EditorDocument) => {
        document.nodes[0]!.connectionPorts![0]!.category = "electrical";
        document.nodes[1]!.connectionPorts![0]!.category = "electrical";
      },
      "incompatible_connection_category",
    ],
    [
      "incompatible explicit medium",
      (document: EditorDocument) => {
        document.nodes[1]!.connectionPorts![0]!.medium = "steam";
      },
      "incompatible_medium",
    ],
  ])("rejects %s with a structured domain error", (_label, mutate, expectedCode) => {
    const document = buildDocument();
    mutate(document);
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      domainError: { code: expectedCode },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("maps a collapsed transformed port direction to invalid_route_input", () => {
    const document = buildDocument();
    document.nodes[0]!.visual.scaleX = 0;
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      domainError: { code: "invalid_route_input", details: { endpoint: "source" } },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("treats an omitted medium as category-level generic", () => {
    const document = buildDocument();
    delete document.nodes[0]!.connectionPorts![0]!.medium;
    const editor = createHeadlessEditor({ initialDocument: document });

    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ).status,
    ).toBe("changed");
  });

  it("compares host-authored custom medium IDs without consulting the UI catalog", () => {
    const document = buildDocument();
    document.nodes[0]!.connectionPorts![0]!.medium = "steam";
    document.nodes[1]!.connectionPorts![0]!.medium = "steam";
    const editor = createHeadlessEditor({ initialDocument: document });

    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ).status,
    ).toBe("changed");
  });

  it("rejects using the same bidirectional port as both endpoints", () => {
    const document = buildDocument();
    document.nodes[0]!.connectionPorts![0]!.role = "bidirectional";
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "pump", portId: "discharge" },
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      domainError: {
        code: "port_occupied",
        details: { endpoint: "target", nodeId: "pump", portId: "discharge" },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("rejects an occupied port before later compatibility checks", () => {
    const document = buildDocument();
    const secondTank = buildDevice({
      id: "tank-2",
      x: 260,
      role: "inlet",
      portId: "inlet",
      outwardX: -1,
    });
    secondTank.connectionPorts![0]!.category = "incompatible";
    document.nodes.push(secondTank);
    const editor = createHeadlessEditor({ initialDocument: document });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ).status,
    ).toBe("changed");
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank-2", portId: "inlet" },
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      domainError: {
        code: "port_occupied",
        details: {
          endpoint: "source",
          nodeId: "pump",
          portId: "discharge",
          occupiedByConnectionId: expect.any(String),
        },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it.each([
    [
      "invalid_route_input",
      [{ id: "blocked-waypoint", position: { x: 48, y: 20 } }],
      ["blocked-waypoint"],
    ],
    ["route_not_found", [], []],
  ] as const)("returns %s without committing", (expectedCode, waypoints, waypointIds) => {
    const document = buildDocument();
    document.nodes.push(buildObstacle("blocker", 44, 0, 8, 40));
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.getSnapshot();

    const result = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "pump", portId: "discharge" },
        target: { nodeId: "tank", portId: "inlet" },
        waypoints,
      }),
    );

    expect(result).toMatchObject({
      status: "failed",
      domainError: {
        code: expectedCode,
        details: {
          blockingObstacleIds: ["blocker"],
          conflictingWaypointIds: waypointIds,
        },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("reconnects one endpoint and reroutes as one undoable command", () => {
    const document = buildConnectedDocument();
    addReconnectTarget(document);
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;
    const routeBefore = before.nodes.find((node) => node.id === connection.routeNodeId)!;

    const result = editor.execute(
      createReconnectTopologyConnectionCommand({
        connectionId: connection.id,
        endpoint: "target",
        replacement: { nodeId: "tank-2", portId: "inlet" },
      }),
    );

    expect(result).toMatchObject({
      status: "changed",
      output: {
        connectionId: connection.id,
        routeNodeId: connection.routeNodeId,
        affectedConnectionIds: [connection.id],
        affectedRouteNodeIds: [connection.routeNodeId],
      },
    });
    const after = editor.exportDocument();
    expect(after.topologicalConnections[0]).toEqual({
      ...connection,
      target: { nodeId: "tank-2", portId: "inlet" },
    });
    expect(after.nodes.find((node) => node.id === connection.routeNodeId)).toMatchObject({
      id: routeBefore.id,
      geometryData: {
        kind: "connection_route",
        connectionId: connection.id,
        mode: "free",
        waypoints: [{ id: "waypoint-1", position: { x: 100, y: 60 } }],
      },
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it.each([
    ["port_occupied", { nodeId: "pump", portId: "discharge" }],
    ["endpoint_not_found", { nodeId: "missing", portId: "inlet" }],
  ] as const)("rejects reconnect with %s without changing state", (code, replacement) => {
    const editor = createHeadlessEditor({ initialDocument: buildConnectedDocument() });
    const connectionId = editor.getSnapshot().document.topologicalConnections[0]!.id;
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createReconnectTopologyConnectionCommand({
          connectionId,
          endpoint: "target",
          replacement,
        }),
      ),
    ).toMatchObject({ status: "failed", domainError: { code } });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("rejects an incompatible reconnect without changing state", () => {
    const document = buildConnectedDocument();
    addReconnectTarget(document);
    const reconnectTarget = document.nodes.find((node) => node.id === "tank-2")!;
    reconnectTarget.connectionPorts![0]!.category = "electrical";
    const editor = createHeadlessEditor({ initialDocument: document });
    const connectionId = editor.getSnapshot().document.topologicalConnections[0]!.id;
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createReconnectTopologyConnectionCommand({
          connectionId,
          endpoint: "target",
          replacement: { nodeId: "tank-2", portId: "inlet" },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: "incompatible_connection_category" },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("switches route mode and replaces ordered user waypoints as one command", () => {
    const editor = createHeadlessEditor({ initialDocument: buildConnectedDocument() });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;

    const result = editor.execute(
      createRerouteConnectionCommand({
        connectionId: connection.id,
        routeMode: "orthogonal",
        waypoints: [
          { id: "waypoint-a", position: { x: 80, y: -40 } },
          { id: "waypoint-b", position: { x: 120, y: -40 } },
        ],
      }),
    );

    expect(result).toMatchObject({
      status: "changed",
      output: {
        connectionId: connection.id,
        routeNodeId: connection.routeNodeId,
      },
    });
    const after = editor.exportDocument();
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);
    expect(
      after.nodes.find((node) => node.id === connection.routeNodeId)?.geometryData,
    ).toMatchObject({
      kind: "connection_route",
      mode: "orthogonal",
      waypoints: [
        { id: "waypoint-a", position: { x: 80, y: -40 } },
        { id: "waypoint-b", position: { x: 120, y: -40 } },
      ],
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("reroutes only the projection while preserving topology and route constraints", () => {
    const document = buildConnectedDocument();
    const connection = document.topologicalConnections[0]!;
    const routeNode = document.nodes.find((node) => node.id === connection.routeNodeId)!;
    if (routeNode.geometryData?.kind !== "connection_route") throw new Error("Expected route");
    routeNode.geometryData.points = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const editor = createHeadlessEditor({ initialDocument: document });
    const before = editor.exportDocument();

    expect(
      editor.execute(createRerouteConnectionCommand({ connectionId: connection.id })),
    ).toMatchObject({
      status: "changed",
      output: { connectionId: connection.id, routeNodeId: connection.routeNodeId },
    });

    const after = editor.exportDocument();
    expect(after.topologicalConnections).toEqual(before.topologicalConnections);
    const rerouted = after.nodes.find((node) => node.id === connection.routeNodeId)!;
    expect(rerouted.geometryData?.points).not.toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(rerouted.geometryData).toMatchObject({
      kind: "connection_route",
      mode: "free",
      waypoints: [{ id: "waypoint-1", position: { x: 100, y: 60 } }],
      clearance: 8,
      leadLength: 16,
    });
  });

  it("keeps the original route when edited waypoints conflict with an obstacle", () => {
    const document = buildConnectedDocument();
    document.nodes.push(buildObstacle("blocker", 80, 40, 40, 40));
    const editor = createHeadlessEditor({ initialDocument: document });
    const connectionId = document.topologicalConnections[0]!.id;
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createRerouteConnectionCommand({
          connectionId,
          waypoints: [{ id: "blocked-waypoint", position: { x: 100, y: 60 } }],
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: {
        code: "invalid_route_input",
        details: {
          blockingObstacleIds: ["blocker"],
          conflictingWaypointIds: ["blocked-waypoint"],
        },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("round-trips canonical topology and connection route state through v2 JSON", () => {
    const document = buildConnectedDocument();

    const parsed = parseEditorDocumentJson(JSON.stringify(document));

    expect(parsed).toEqual({ ok: true, value: document });
    if (!parsed.ok) throw new Error("Expected valid topology document");
    const importedEditor = createHeadlessEditor();
    expect(
      importedEditor.resetDocument(parsed.value, {
        lifecycleType: "replace",
        reason: "topology-import",
      }),
    ).toEqual({ status: "applied", documentChanged: true });
    expect(importedEditor.exportDocument()).toEqual(document);
  });

  it.each([
    [
      "missing endpoint port",
      (document: EditorDocument) => {
        document.topologicalConnections[0]!.target.portId = "missing";
      },
      "topologicalConnections[0].target.portId",
    ],
    [
      "duplicate port occupancy",
      (document: EditorDocument) => {
        const connection = structuredClone(document.topologicalConnections[0]!);
        const route = structuredClone(
          document.nodes.find((node) => node.type === "connection_route")!,
        );
        connection.id = "connection-duplicate";
        connection.routeNodeId = "route-duplicate";
        route.id = "route-duplicate";
        if (route.geometryData?.kind !== "connection_route") throw new Error("Expected route");
        route.geometryData.connectionId = connection.id;
        document.topologicalConnections.push(connection);
        document.nodes.push(route);
      },
      "occupied more than once",
    ],
    [
      "invalid endpoint direction",
      (document: EditorDocument) => {
        document.nodes[1]!.connectionPorts![0]!.role = "outlet";
      },
      "cannot be a target",
    ],
    [
      "incompatible category",
      (document: EditorDocument) => {
        document.nodes[1]!.connectionPorts![0]!.category = "compressed-air";
      },
      "categories",
    ],
    [
      "incompatible explicit medium",
      (document: EditorDocument) => {
        document.nodes[1]!.connectionPorts![0]!.medium = "steam";
      },
      "media",
    ],
    [
      "mismatched route back-reference",
      (document: EditorDocument) => {
        const route = document.nodes.find((node) => node.type === "connection_route");
        if (route?.geometryData?.kind !== "connection_route") throw new Error("Expected route");
        route.geometryData.connectionId = "another-connection";
      },
      "back-reference",
    ],
    [
      "connection without route",
      (document: EditorDocument) => {
        document.topologicalConnections[0]!.routeNodeId = "missing-route";
      },
      "route node",
    ],
    [
      "route without connection",
      (document: EditorDocument) => {
        document.topologicalConnections = [];
      },
      "was not found",
    ],
  ])("rejects imported topology with %s", (_label, mutate, expectedMessage) => {
    const document = buildConnectedDocument();
    mutate(document);

    const parsed = parseEditorDocumentJson(JSON.stringify(document));

    expect(parsed).toMatchObject({ ok: false, error: expect.stringContaining(expectedMessage) });
  });
});

it("keeps one route flow through rerouting, rollback, deletion and reopen", () => {
  const initialDocument = buildConnectedDocument();
  initialDocument.dataSources.connections =
    playbackDocument(initialDocument).dataSources.connections;
  const editor = createHeadlessEditor({ initialDocument });
  const { id: connectionId, routeNodeId: id } = initialDocument.topologicalConnections[0]!;
  const flowSpeedBinding = { connectionId: "station", deviceId: "pump", propertyId: "speed" };
  const patch = {
    flowEnabled: true,
    arrowEnd: true,
    flowSpeedMode: "signed" as const,
    flowSpeedBinding,
    flowStyle: { kind: "particles" as const, color: "#11bb33", width: 5, spacing: 18 },
    signedFlow: { fullScale: 100, start: 2, stop: 1 },
  };
  expect(editor.execute(createUpdatePipeStyleCommand({ id, patch })).status).toBe("changed");
  expect(editor.execute(createMoveNodesCommand([{ id: "tank", patch: { x: 200 } }])).status).toBe(
    "changed",
  );
  expect(
    editor.execute(
      createRerouteConnectionCommand({
        connectionId,
        waypoints: [{ id: "a", position: { x: 100, y: 80 } }],
      }),
    ).status,
  ).toBe("changed");
  const saved = editor.exportDocument();
  expect(saved.topologicalConnections).toEqual(initialDocument.topologicalConnections);
  expect(
    editor.execute(
      createRerouteConnectionCommand({
        connectionId,
        waypoints: [{ id: "blocked", position: { x: 20, y: 20 } }],
      }),
    ).status,
  ).toBe("failed");
  expect(editor.exportDocument()).toEqual(saved);
  editor.execute(createDeleteNodesCommand({ targetIds: [id] }));
  expect(collectRequiredBindingSources(editor.exportDocument())).toEqual([]);
  editor.undo();
  expect(editor.exportDocument()).toEqual(saved);
  const reopened = parseEditorDocumentJson(JSON.stringify(saved));
  if (!reopened.ok) throw Error(reopened.error);
  const geometry = reopened.value.nodes.find((n) => n.id === id)!.geometryData!;
  expect(geometry).toMatchObject({ ...patch, kind: "connection_route", connectionId });
  expect(collectRequiredBindingSources(reopened.value)).toEqual([flowSpeedBinding]);
  expect(resolvePipeFlowVelocity(geometry, { speed: -25 })).toBe(-30);
  geometry.flowStyle!.spacing = 0;
  expect(parseEditorDocumentJson(JSON.stringify(reopened.value)).ok).toBe(false);
  editor.redo();
  expect(editor.exportDocument().topologicalConnections).toEqual([]);
});
