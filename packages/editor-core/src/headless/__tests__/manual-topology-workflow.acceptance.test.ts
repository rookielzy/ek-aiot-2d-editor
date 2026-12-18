import { describe, expect, it, vi } from "vitest";

import {
  classifyTopologyConnectionPort,
  connectionRouter,
  createAddPipeCommand,
  createAddInstanceConnectionPortCommand,
  createHeadlessEditor,
  createTopologyConnectionCommand,
  createTransformNodesCommand,
  EditorSchemaVersion,
  parseEditorDocumentJson,
} from "../../index";

import {
  createBlockedPumpTankFixture,
  createCrossingFixture,
  createPumpTankFixture,
  createV1VisualPipeFixtureJson,
} from "../manualTopologyFixtures";

function worldRoutePoints(document: ReturnType<typeof createPumpTankFixture>, routeNodeId: string) {
  const route = document.nodes.find((node) => node.id === routeNodeId);
  if (route?.geometryData?.kind !== "connection_route") throw new Error("Expected route node");
  return route.geometryData.points.map((point) => ({
    x: route.visual.x + point.x,
    y: route.visual.y + point.y,
  }));
}

describe("complete manual topology workflow acceptance", () => {
  it("uses a document-authored first port immediately in the existing topology flow", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000900")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000901")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000902");
    const document = createPumpTankFixture();
    const pump = document.nodes.find((node) => node.id === "pump")!;
    delete pump.connectionPorts;
    const editor = createHeadlessEditor({ initialDocument: document });

    const addResult = editor.execute(
      createAddInstanceConnectionPortCommand({
        nodeId: "pump",
        existingPortIds: [],
        objectRenderType: "svg",
        port: {
          name: "Discharge",
          role: "outlet",
          medium: "water",
          position: { x: 1, y: 0.5 },
          outward: { x: 1, y: 0 },
        },
      }),
    );
    expect(addResult).toMatchObject({
      status: "changed",
      output: { nodeId: "pump", portId: "00000000-0000-4000-8000-000000000900" },
    });
    if (addResult.status !== "changed") throw new Error("Expected first port creation");

    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: addResult.output?.portId ?? "" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.getSnapshot()).toMatchObject({ revision: 2, documentRevision: 2 });
    expect(editor.exportDocument().topologicalConnections[0]?.source).toEqual({
      nodeId: "pump",
      portId: "00000000-0000-4000-8000-000000000900",
    });
  });

  it("creates the shared right-facing pump to left-facing tank connection once", () => {
    vi.spyOn(crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000901")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000902");
    const editor = createHeadlessEditor({ initialDocument: createPumpTankFixture() });

    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({
      status: "changed",
      output: {
        connectionId: "00000000-0000-4000-8000-000000000901",
        routeNodeId: "00000000-0000-4000-8000-000000000902",
      },
    });

    const snapshot = editor.getSnapshot();
    expect(snapshot).toMatchObject({
      revision: 1,
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(editor.getResolvedHistoryTargets()).toMatchObject({
      undoTarget: { kind: "entry", commandType: "topology.connection.create" },
      redoTarget: null,
    });
    const connection = snapshot.document.topologicalConnections[0]!;
    const pump = snapshot.document.nodes.find((node) => node.id === "pump")!;
    const discharge = pump.connectionPorts?.find((port) => port.id === "discharge");
    if (!discharge) throw new Error("Expected pump discharge port");
    expect(
      classifyTopologyConnectionPort({
        candidate: { node: pump, port: discharge },
        connections: snapshot.document.topologicalConnections,
      }),
    ).toBe("occupied");
    expect(worldRoutePoints(editor.exportDocument(), connection.routeNodeId)).toEqual([
      { x: 40, y: 20 },
      { x: 56, y: 20 },
      { x: 144, y: 20 },
      { x: 160, y: 20 },
    ]);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(createPumpTankFixture());
  });

  it("keeps topology identities while rotating and copying the selected subgraph", () => {
    const editor = createHeadlessEditor({ initialDocument: createPumpTankFixture() });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ).status,
    ).toBe("changed");
    const originalConnection = editor.exportDocument().topologicalConnections[0]!;
    const originalRoute = worldRoutePoints(editor.exportDocument(), originalConnection.routeNodeId);

    expect(
      editor.execute(
        createTransformNodesCommand([{ id: "pump", patch: { rotation: 37, x: 20, y: 10 } }]),
      ).status,
    ).toBe("changed");
    const transformed = editor.exportDocument();
    expect(transformed.topologicalConnections).toEqual([originalConnection]);
    const transformedRoute = worldRoutePoints(transformed, originalConnection.routeNodeId);
    expect(transformedRoute).not.toEqual(originalRoute);
    expect(transformedRoute[0]!.x).toBeCloseTo(39.9091, 4);
    expect(transformedRoute[0]!.y).toBeCloseTo(50.04531, 4);

    editor.setSelectedNodeIds(["pump", "tank"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    expect(editor.pasteClipboard().status).toBe("changed");
    const afterPaste = editor.exportDocument();
    expect(afterPaste.topologicalConnections).toHaveLength(2);
    expect(afterPaste.topologicalConnections[1]).not.toEqual(originalConnection);
    expect(
      [
        afterPaste.topologicalConnections[1]!.source.nodeId,
        afterPaste.topologicalConnections[1]!.target.nodeId,
      ].every((nodeId) => nodeId !== "pump" && nodeId !== "tank"),
    ).toBe(true);
  });

  it("leaves every persistent and session projection untouched when routing has no solution", () => {
    const editor = createHeadlessEditor({ initialDocument: createBlockedPumpTankFixture() });
    editor.setSelectedNodeIds(["pump"]);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const snapshotListener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(snapshotListener);
    editor.subscribeDocumentChanges(documentListener);
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "pump", portId: "discharge" },
          target: { nodeId: "tank", portId: "inlet" },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: {
        code: "route_not_found",
        details: { blockingObstacleIds: ["lead-blocker"] },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot()).toMatchObject({
      revision: before.revision,
      documentRevision: 0,
      session: { selectedNodeIds: ["pump"], clipboard: { pasteCount: 0 } },
      capabilities: { canUndo: false, canRedo: false },
    });
    expect(snapshotListener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("diagnoses a non-connected crossing without creating a topology fact", () => {
    const fixture = createCrossingFixture();

    expect(connectionRouter.diagnoseCrossings(fixture.routes)).toEqual([
      {
        connectionId: "vertical",
        point: { x: 100, y: 100 },
        routeSegmentIndex: 0,
        softRouteSegmentIndex: 0,
      },
    ]);
    expect(fixture.document.topologicalConnections).toEqual([]);
  });

  it("migrates and preserves a flowing v1 visual pipe independently from topology", () => {
    const parsed = parseEditorDocumentJson(createV1VisualPipeFixtureJson());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.error);
    const editor = createHeadlessEditor({ initialDocument: parsed.value });

    expect(
      editor.execute(
        createAddPipeCommand({
          points: [
            { x: 20, y: 80 },
            { x: 120, y: 80 },
          ],
        }),
      ).status,
    ).toBe("changed");
    expect(editor.exportDocument()).toMatchObject({
      schemaVersion: EditorSchemaVersion,
      topologicalConnections: [],
      nodes: [
        {
          id: "legacy-visual-pipe",
          type: "pipe_path",
          geometryData: { kind: "pipe_path", flowEnabled: true },
        },
        { type: "pipe_path", geometryData: { kind: "pipe_path" } },
      ],
    });
  });
});
