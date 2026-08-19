import { describe, expect, it, vi } from "vitest";

import {
  createHeadlessEditor,
  createTopologyConnectionCommand,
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
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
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

function buildConnectedDocument(): EditorDocument {
  const editor = createHeadlessEditor({ initialDocument: buildDocument() });
  const result = editor.execute(
    createTopologyConnectionCommand({
      source: { nodeId: "pump", portId: "discharge" },
      target: { nodeId: "tank", portId: "inlet" },
      routeMode: "free",
      waypoints: [{ id: "waypoint-1", position: { x: 100, y: 60 } }],
    }),
  );
  if (result.status !== "changed") throw new Error("Expected connected document fixture");
  return editor.exportDocument();
}

describe("topology connection through HeadlessEditor", () => {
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
