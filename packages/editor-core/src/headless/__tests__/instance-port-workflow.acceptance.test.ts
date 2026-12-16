import { describe, expect, it, vi } from "vitest";

import {
  createAddInstanceConnectionPortCommand,
  createDeleteInstanceConnectionPortCommand,
  createDeleteNodesCommand,
  createHeadlessEditor,
  createTopologyConnectionCommand,
  createUpdateInstanceConnectionPortCommand,
  EditorSchemaVersion,
  parseEditorDocumentJson,
  type ConnectionPort,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../index";

function createRect(id: string, x: number, connectionPorts?: ConnectionPort[]): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 1,
    },
    ...(connectionPorts?.length ? { connectionPorts } : {}),
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createAcceptanceDocument(): EditorDocument {
  const targetPort: ConnectionPort = {
    id: "return",
    name: "Return",
    role: "inlet",
    category: "process-piping",
    medium: "water",
    position: { x: 0, y: 0.5 },
    outward: { x: -1, y: 0 },
  };
  const blocker = createRect("blocker", 119);
  blocker.visual.y = 19;
  blocker.visual.width = 2;
  blocker.visual.height = 2;

  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 960, height: 540 },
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
      createRect("equipment", 0),
      createRect("target", 320, [targetPort]),
      blocker,
      createRect("unselected-external", 640),
    ],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

function findNode(document: EditorDocument, nodeId: string): NodeInstance {
  const node = document.nodes.find(({ id }) => id === nodeId);
  if (!node) throw new Error(`Missing node ${nodeId}`);
  return node;
}

describe("complete instance connection-port workflow acceptance", () => {
  it("keeps one canonical workflow through authoring, topology, history, copy, deletion and reload", () => {
    vi.spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000900")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000901")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000902");
    const editor = createHeadlessEditor({
      initialDocument: createAcceptanceDocument(),
      initialSession: { selectedNodeIds: ["equipment"] },
    });

    const addResult = editor.execute(
      createAddInstanceConnectionPortCommand({
        nodeId: "equipment",
        existingPortIds: [],
        objectRenderType: "rect",
        port: {
          name: "Supply",
          role: "outlet",
          medium: "water",
          position: { x: 1, y: 0.5 },
          outward: { x: 1, y: 0 },
        },
      }),
    );
    expect(addResult).toMatchObject({
      status: "changed",
      output: { nodeId: "equipment", portId: "00000000-0000-4000-8000-000000000900" },
    });
    if (addResult.status !== "changed") throw new Error("Expected first port creation");
    const portId = addResult.output?.portId ?? "";
    expect(editor.getSnapshot().documentRevision).toBe(1);

    const connectionResult = editor.execute(
      createTopologyConnectionCommand({
        source: { nodeId: "equipment", portId },
        target: { nodeId: "target", portId: "return" },
      }),
    );
    expect(connectionResult).toMatchObject({ status: "changed" });
    if (connectionResult.status !== "changed") throw new Error("Expected topology creation");
    const connectionId = connectionResult.output?.connectionId ?? "";
    const routeNodeId = connectionResult.output?.routeNodeId ?? "";
    expect(editor.getSnapshot().documentRevision).toBe(2);

    const documentsAfterActions: EditorDocument[] = [];
    for (const patch of [
      { name: "Primary supply" },
      { description: "Roof loop" },
      { position: { x: 0.75, y: 0.75 } },
      { outward: { x: 0, y: 2 } },
    ] as const) {
      const revision = editor.getSnapshot().documentRevision;
      expect(
        editor.execute(
          createUpdateInstanceConnectionPortCommand({
            nodeId: "equipment",
            portId,
            patch,
          }),
        ),
      ).toMatchObject({
        status: "changed",
        output: { nodeId: "equipment", portId },
      });
      expect(editor.getSnapshot().documentRevision).toBe(revision + 1);
      documentsAfterActions.push(editor.exportDocument());
    }

    const fullyEdited = documentsAfterActions[3]!;
    expect(findNode(fullyEdited, "equipment").connectionPorts?.[0]).toMatchObject({
      id: portId,
      name: "Primary supply",
      description: "Roof loop",
      position: { x: 0.75, y: 0.75 },
      outward: { x: 0, y: 1 },
    });
    expect(findNode(fullyEdited, routeNodeId).geometryData).not.toEqual(
      findNode(documentsAfterActions[1]!, routeNodeId).geometryData,
    );

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(documentsAfterActions[2]);
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(documentsAfterActions[1]);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(documentsAfterActions[2]);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(fullyEdited);

    expect(editor.setSelectedNodeIds(["equipment"])).toBe(true);
    expect(editor.copySelectedNodes()).toMatchObject({ status: "copied" });
    const beforeFailedRoute = editor.getSnapshot();
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId,
          patch: { position: { x: 1, y: 0.25 }, outward: { x: 1, y: 0 } },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: {
        code: "route_not_found",
        details: { blockingObstacleIds: ["blocker"] },
      },
    });
    expect(editor.getSnapshot()).toBe(beforeFailedRoute);

    expect(editor.setSelectedNodeIds(["equipment", "target"])).toBe(true);
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const pasteRevision = editor.getSnapshot().documentRevision;
    expect(editor.pasteClipboard()).toMatchObject({ status: "changed" });
    expect(editor.getSnapshot().documentRevision).toBe(pasteRevision + 1);
    const afterPaste = editor.exportDocument();
    const copiedConnection = afterPaste.topologicalConnections.find(
      ({ id }) => id !== connectionId,
    );
    if (!copiedConnection) throw new Error("Expected copied internal topology");
    expect([copiedConnection.source.nodeId, copiedConnection.target.nodeId]).not.toContain(
      "unselected-external",
    );
    expect(copiedConnection.source).toMatchObject({ portId });
    expect(copiedConnection.target).toMatchObject({ portId: "return" });
    expect(copiedConnection.source.nodeId).not.toBe("equipment");
    expect(copiedConnection.target.nodeId).not.toBe("target");

    expect(editor.execute(createDeleteNodesCommand({ targetIds: [routeNodeId] }))).toMatchObject({
      status: "changed",
      output: { connectionIds: [connectionId], routeNodeIds: [routeNodeId] },
    });
    expect(
      editor.execute(createDeleteInstanceConnectionPortCommand({ nodeId: "equipment", portId })),
    ).toEqual({ status: "changed", output: { nodeId: "equipment", portId } });
    expect(findNode(editor.exportDocument(), "equipment")).not.toHaveProperty("connectionPorts");

    const refreshedRectMaterial: MaterialItem = {
      type: "rect",
      name: "Refreshed rectangle",
      category: "basic_shape",
      thumbnail: "",
      defaultVisual: { width: 120, height: 80, renderType: "rect" },
      connectionPorts: [
        {
          id: "catalog-default",
          name: "Catalog default",
          role: "outlet",
          category: "process-piping",
          medium: "water",
          position: { x: 1, y: 0.5 },
          outward: { x: 1, y: 0 },
        },
      ],
    };
    expect(editor.setMaterials([refreshedRectMaterial])).toBe(true);
    expect(findNode(editor.exportDocument(), "equipment")).not.toHaveProperty("connectionPorts");

    const exported = editor.exportDocument();
    const parsed = parseEditorDocumentJson(JSON.stringify(exported));
    expect(parsed).toEqual({ ok: true, value: exported });
    if (!parsed.ok) throw new Error(parsed.error);
    const reloaded = createHeadlessEditor({ initialDocument: parsed.value });
    expect(findNode(reloaded.exportDocument(), "equipment")).not.toHaveProperty("connectionPorts");
    expect(
      findNode(reloaded.exportDocument(), copiedConnection.source.nodeId).connectionPorts?.[0],
    ).toMatchObject({ id: portId, name: "Primary supply", description: "Roof loop" });
  });
});
