import { describe, expect, it, vi } from "vitest";

import {
  createHeadlessEditor,
  createTopologyBranchCommand,
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../index";

function buildExternalDevice(params: {
  id: string;
  x: number;
  y: number;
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
      y: params.y,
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

function buildBranchDocument(): EditorDocument {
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
      buildExternalDevice({
        id: "pump",
        x: 0,
        y: 80,
        role: "outlet",
        portId: "discharge",
        outwardX: 1,
      }),
      buildExternalDevice({
        id: "tank-a",
        x: 240,
        y: 0,
        role: "inlet",
        portId: "inlet",
        outwardX: -1,
      }),
      buildExternalDevice({
        id: "tank-b",
        x: 240,
        y: 160,
        role: "inlet",
        portId: "inlet",
        outwardX: -1,
      }),
    ],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

function buildObstacle(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
): NodeInstance {
  const obstacle = buildExternalDevice({
    id,
    x,
    y,
    role: "inlet",
    portId: "unused",
    outwardX: -1,
  });
  obstacle.visual.width = width;
  obstacle.visual.height = height;
  delete obstacle.connectionPorts;
  return obstacle;
}

function buildTeeMaterial(): MaterialItem {
  return {
    type: "tee",
    name: "Tee",
    category: "hvac",
    thumbnail: "",
    defaultVisual: { width: 40, height: 40, renderType: "rect" },
    connectionPorts: [
      {
        id: "inlet",
        name: "Inlet",
        role: "inlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0, y: 0.5 },
        outward: { x: -1, y: 0 },
      },
      {
        id: "outlet-a",
        name: "Outlet A",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.25 },
        outward: { x: 1, y: 0 },
      },
      {
        id: "outlet-b",
        name: "Outlet B",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.75 },
        outward: { x: 1, y: 0 },
      },
    ],
  };
}

function createBranchInput() {
  return {
    fittingMaterial: buildTeeMaterial(),
    dropWorld: { x: 140, y: 100 },
    connections: [
      {
        source: { kind: "external" as const, nodeId: "pump", portId: "discharge" },
        target: { kind: "fitting" as const, portId: "inlet" },
      },
      {
        source: { kind: "fitting" as const, portId: "outlet-a" },
        target: { kind: "external" as const, nodeId: "tank-a", portId: "inlet" },
      },
      {
        source: { kind: "fitting" as const, portId: "outlet-b" },
        target: { kind: "external" as const, nodeId: "tank-b", portId: "inlet" },
      },
    ],
  };
}

describe("topology branch through HeadlessEditor", () => {
  it("creates one explicit fitting and all binary connections in one history entry", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000201")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000202")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000203")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000204")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000205")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000206")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000207");
    const editor = createHeadlessEditor({ initialDocument: buildBranchDocument() });

    const result = editor.execute(createTopologyBranchCommand(createBranchInput()));

    expect(result).toEqual({
      status: "changed",
      output: {
        fittingNodeId: "00000000-0000-4000-8000-000000000201",
        connectionIds: [
          "00000000-0000-4000-8000-000000000202",
          "00000000-0000-4000-8000-000000000204",
          "00000000-0000-4000-8000-000000000206",
        ],
        routeNodeIds: [
          "00000000-0000-4000-8000-000000000203",
          "00000000-0000-4000-8000-000000000205",
          "00000000-0000-4000-8000-000000000207",
        ],
        affectedNodeIds: [
          "00000000-0000-4000-8000-000000000201",
          "pump",
          "tank-a",
          "tank-b",
          "00000000-0000-4000-8000-000000000203",
          "00000000-0000-4000-8000-000000000205",
          "00000000-0000-4000-8000-000000000207",
        ],
        affectedConnectionIds: [
          "00000000-0000-4000-8000-000000000202",
          "00000000-0000-4000-8000-000000000204",
          "00000000-0000-4000-8000-000000000206",
        ],
        affectedRouteNodeIds: [
          "00000000-0000-4000-8000-000000000203",
          "00000000-0000-4000-8000-000000000205",
          "00000000-0000-4000-8000-000000000207",
        ],
      },
      selectionHint: {
        kind: "replace",
        nodeIds: [
          "00000000-0000-4000-8000-000000000201",
          "00000000-0000-4000-8000-000000000203",
          "00000000-0000-4000-8000-000000000205",
          "00000000-0000-4000-8000-000000000207",
        ],
      },
    });
    const changedDocument = editor.exportDocument();
    expect(editor.getSnapshot()).toMatchObject({
      revision: 1,
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(changedDocument.nodes.find((node) => node.type === "tee")).toMatchObject({
      id: "00000000-0000-4000-8000-000000000201",
      connectionPorts: [{ id: "inlet" }, { id: "outlet-a" }, { id: "outlet-b" }],
    });
    expect(changedDocument.topologicalConnections).toHaveLength(3);
    expect(
      changedDocument.topologicalConnections.every(
        (connection) => connection.source !== undefined && connection.target !== undefined,
      ),
    ).toBe(true);
    expect(
      new Set(
        changedDocument.topologicalConnections.flatMap((connection) => [
          `${connection.source.nodeId}:${connection.source.portId}`,
          `${connection.target.nodeId}:${connection.target.portId}`,
        ]),
      ).size,
    ).toBe(6);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(buildBranchDocument());
    expect(editor.undo()).toEqual({ status: "no-op" });

    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(changedDocument);
  });

  it("rejects branch-local fitting port reuse without any observable change", () => {
    const input = createBranchInput();
    input.connections[2]!.source.portId = "outlet-a";
    const editor = createHeadlessEditor({ initialDocument: buildBranchDocument() });
    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    const result = editor.execute(createTopologyBranchCommand(input));

    expect(result).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: {
        code: "port_occupied",
        details: {
          endpoint: "source",
          nodeId: expect.any(String),
          portId: "outlet-a",
          occupiedByConnectionId: expect.any(String),
        },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toMatchObject({
      selectedNodeIds: ["pump"],
      clipboard: { pasteCount: 0 },
    });
    expect(editor.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: false });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("rolls back the whole branch when a later connection has incompatible media", () => {
    const input = createBranchInput();
    input.fittingMaterial.connectionPorts![2]!.medium = "oil";
    const editor = createHeadlessEditor({ initialDocument: buildBranchDocument() });
    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    const result = editor.execute(createTopologyBranchCommand(input));

    expect(result).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: {
        code: "incompatible_medium",
        details: { sourceMedium: "oil", targetMedium: "water" },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toMatchObject({
      selectedNodeIds: ["pump"],
      clipboard: { pasteCount: 0 },
    });
    expect(editor.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: false });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("rolls back the whole branch when a later connection has no route", () => {
    const document = buildBranchDocument();
    document.nodes.push(buildObstacle("blocker", 216, 160, 8, 40));
    const editor = createHeadlessEditor({ initialDocument: document });
    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    const result = editor.execute(createTopologyBranchCommand(createBranchInput()));

    expect(result).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: {
        code: "route_not_found",
        details: { blockingObstacleIds: ["blocker"] },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toMatchObject({
      selectedNodeIds: ["pump"],
      clipboard: { pasteCount: 0 },
    });
    expect(editor.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: false });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "missing fitting port",
      mutate: (input: ReturnType<typeof createBranchInput>) => {
        input.connections[0]!.target.portId = "missing";
      },
      code: "endpoint_not_found",
    },
    {
      name: "invalid fitting direction",
      mutate: (input: ReturnType<typeof createBranchInput>) => {
        input.fittingMaterial.connectionPorts![0]!.role = "outlet";
      },
      code: "invalid_port_direction",
    },
    {
      name: "incompatible fitting category",
      mutate: (input: ReturnType<typeof createBranchInput>) => {
        input.fittingMaterial.connectionPorts![2]!.category = "electrical";
      },
      code: "incompatible_connection_category",
    },
    {
      name: "non-finite fitting placement",
      mutate: (input: ReturnType<typeof createBranchInput>) => {
        input.dropWorld.x = Number.NaN;
      },
      code: "invalid_route_input",
    },
  ])("rejects $name before committing the branch", ({ mutate, code }) => {
    const input = createBranchInput();
    mutate(input);
    const editor = createHeadlessEditor({ initialDocument: buildBranchDocument() });
    const before = editor.getSnapshot();

    expect(editor.execute(createTopologyBranchCommand(input))).toMatchObject({
      status: "failed",
      reason: "execution-error",
      domainError: { code },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: false });
  });
});
