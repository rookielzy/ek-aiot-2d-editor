import { describe, expect, it, vi } from "vitest";

import {
  ConnectionPortCommandErrorCode,
  createAddInstanceConnectionPortCommand,
  createHeadlessEditor,
  createUpdateInstanceConnectionPortCommand,
  EditorSchemaVersion,
  parseEditorDocumentJson,
  type ConnectionPort,
  type EditorDocument,
  type NodeInstance,
} from "../../index";

function buildPort(id: string, name: string, description?: string): ConnectionPort {
  return {
    id,
    name,
    ...(description === undefined ? {} : { description }),
    role: "bidirectional",
    category: "process-piping",
    position: { x: 0.5, y: 0.5 },
    outward: { x: 1, y: 0 },
  };
}

function buildNode(
  id: string,
  options: { type?: string; ports?: ConnectionPort[] } = {},
): NodeInstance {
  return {
    id,
    type: options.type ?? "rect",
    name: `Node ${id}`,
    visual: {
      x: 0,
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
      stroke: "#000000",
      strokeWidth: 1,
    },
    ...(options.ports?.length ? { connectionPorts: options.ports } : {}),
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    topologicalConnections: [],
  };
}

function labels(editor: ReturnType<typeof createHeadlessEditor>, nodeId = "equipment") {
  return editor
    .getSnapshot()
    .document.nodes.find((node) => node.id === nodeId)
    ?.connectionPorts?.map(({ id, name, description }) => ({ id, name, description }));
}

describe("HeadlessEditor instance connection-port labels", () => {
  it("adds the first complete instance port with an issued stable identity", () => {
    const issuedPortId = "7aa60ce6-a51c-4c7d-a70c-f3dcf214aa9d";
    const random = vi
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue(issuedPortId as ReturnType<typeof crypto.randomUUID>);
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment")]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });
    const listener = vi.fn();
    editor.subscribe(listener);

    const command = createAddInstanceConnectionPortCommand({
      nodeId: "equipment",
      existingPortIds: [],
      port: {
        name: "  Supply  ",
        description: "  Primary loop  ",
        role: "outlet",
        medium: "water",
        position: { x: 0.25, y: 0.75 },
        outward: { x: 3, y: 4 },
      },
    });
    expect(random).toHaveBeenCalledTimes(1);
    random.mockRestore();

    expect(editor.execute(command)).toEqual({
      status: "changed",
      output: { nodeId: "equipment", portId: issuedPortId },
    });
    expect(editor.getSnapshot().document.nodes[0]?.connectionPorts).toEqual([
      {
        id: issuedPortId,
        name: "Supply",
        description: "Primary loop",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 0.25, y: 0.75 },
        outward: { x: 0.6, y: 0.8 },
      },
    ]);
    expect(editor.getSnapshot()).toMatchObject({
      revision: 1,
      documentRevision: 1,
      session: { selectedNodeIds: ["equipment"] },
      capabilities: { canUndo: true },
    });
    expect(listener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.nodes[0]?.connectionPorts).toBeUndefined();
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.nodes[0]?.connectionPorts?.[0]?.id).toBe(issuedPortId);

    const exported = editor.exportDocument();
    expect(exported.schemaVersion).toBe(2);
    expect(parseEditorDocumentJson(JSON.stringify(exported))).toEqual({
      ok: true,
      value: exported,
    });
  });

  it("retries an issued identity collision and rejects a duplicate local name atomically", () => {
    const existing = buildPort("collision", "Port 1");
    vi.spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValueOnce("collision" as ReturnType<typeof crypto.randomUUID>)
      .mockReturnValueOnce("collision-safe" as ReturnType<typeof crypto.randomUUID>);
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment", { ports: [existing] })]),
    });
    const snapshot = editor.getSnapshot();

    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: ["collision"],
          port: {
            name: "Other",
            role: "inlet",
            position: { x: 0, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({
      status: "changed",
      output: { nodeId: "equipment", portId: "collision-safe" },
    });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document).toEqual(snapshot.document);

    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: ["collision"],
          port: {
            name: " Port 1 ",
            role: "outlet",
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.DUPLICATE_PORT_NAME },
    });
    expect(editor.getSnapshot().document).toEqual(snapshot.document);
  });

  it.each([
    [
      "missing object",
      "missing",
      buildNode("equipment"),
      ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND,
    ],
    [
      "ineligible object",
      "text",
      buildNode("text", { type: "text_single" }),
      ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT,
    ],
  ] as const)("rejects add for %s without observable effects", (_label, nodeId, node, code) => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([node]),
      initialSession: { selectedNodeIds: [node.id] },
    });
    const listener = vi.fn();
    editor.subscribe(listener);
    const snapshot = editor.getSnapshot();

    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId,
          existingPortIds: node.connectionPorts?.map((port) => port.id) ?? [],
          port: {
            name: "Port 1",
            role: "inlet",
            position: { x: 0.5, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({ status: "failed", domainError: { code } });
    expect(editor.getSnapshot()).toBe(snapshot);
    expect(listener).not.toHaveBeenCalled();
  });

  it.each([
    [
      "blank name",
      { name: "   ", role: "inlet", position: { x: 0.5, y: 0.5 }, outward: { x: 1, y: 0 } },
    ],
    [
      "invalid role",
      { name: "Port 1", role: "source", position: { x: 0.5, y: 0.5 }, outward: { x: 1, y: 0 } },
    ],
    [
      "unsupported medium",
      {
        name: "Port 1",
        role: "inlet",
        medium: "steam",
        position: { x: 0.5, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
    [
      "outside position",
      { name: "Port 1", role: "inlet", position: { x: 1.1, y: 0.5 }, outward: { x: 1, y: 0 } },
    ],
    [
      "zero direction",
      { name: "Port 1", role: "inlet", position: { x: 0.5, y: 0.5 }, outward: { x: 0, y: 0 } },
    ],
  ] as const)("rejects %s add input without changing the document", (_label, port) => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment")]),
    });
    const snapshot = editor.getSnapshot();
    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: [],
          port: port as Parameters<typeof createAddInstanceConnectionPortCommand>[0]["port"],
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.INVALID_PORT_INPUT },
    });
    expect(editor.getSnapshot()).toBe(snapshot);
  });

  it("trims and updates a port name and description through one public command", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("supply", "Supply", "Old")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });
    const listener = vi.fn();
    editor.subscribe(listener);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { name: "  Chilled supply  ", description: "  Primary loop  " },
        }),
      ),
    ).toEqual({
      status: "changed",
      output: { nodeId: "equipment", portId: "supply" },
    });
    expect(labels(editor)).toEqual([
      { id: "supply", name: "Chilled supply", description: "Primary loop" },
    ]);
    expect(editor.getSnapshot()).toMatchObject({
      revision: 1,
      documentRevision: 1,
      session: { selectedNodeIds: ["equipment"] },
      capabilities: { canUndo: true },
    });
    expect(listener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(labels(editor)).toEqual([{ id: "supply", name: "Supply", description: "Old" }]);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(labels(editor)?.[0]?.name).toBe("Chilled supply");
  });

  it("clears an optional description and treats canonical equality as a no-op", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("return", "Return", "Secondary")] }),
      ]),
    });

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "return",
          patch: { description: "   " },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(labels(editor)).toEqual([{ id: "return", name: "Return", description: undefined }]);

    const snapshot = editor.getSnapshot();
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "return",
          patch: { name: " Return ", description: "" },
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(snapshot);
  });

  it.each([
    [
      "missing object",
      { nodeId: "missing", portId: "port", patch: { name: "New" } },
      ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND,
    ],
    [
      "ineligible object",
      { nodeId: "text", portId: "port", patch: { name: "New" } },
      ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT,
    ],
    [
      "missing port",
      { nodeId: "equipment", portId: "missing", patch: { name: "New" } },
      ConnectionPortCommandErrorCode.PORT_NOT_FOUND,
    ],
    [
      "blank name",
      { nodeId: "equipment", portId: "port", patch: { name: "   " } },
      ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
    ],
  ] as const)("rejects %s without observable effects", (_label, input, code) => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("port", "Port")] }),
        buildNode("text", { type: "text_single", ports: [buildPort("port", "Port")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });
    expect(editor.copySelectedNodes()).toMatchObject({ status: "copied" });
    const listener = vi.fn();
    editor.subscribe(listener);
    const snapshot = editor.getSnapshot();

    expect(editor.execute(createUpdateInstanceConnectionPortCommand(input))).toMatchObject({
      status: "failed",
      domainError: { code },
    });
    expect(editor.getSnapshot()).toBe(snapshot);
    expect(editor.getSnapshot().session).toBe(snapshot.session);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual(["equipment"]);
    expect(editor.getSnapshot().session.clipboard.nodes).toHaveLength(1);
    expect(editor.getSnapshot().capabilities.canUndo).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it("requires an eligible material render type for unknown object types", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("custom", { type: "custom-equipment", ports: [buildPort("port", "Port")] }),
      ]),
    });
    const input = {
      nodeId: "custom",
      portId: "port",
      patch: { name: "Renamed" },
    } as const;

    expect(editor.execute(createUpdateInstanceConnectionPortCommand(input))).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT },
    });
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({ ...input, objectRenderType: "svg" }),
      ),
    ).toMatchObject({ status: "changed" });
  });

  it("rejects a newly introduced duplicate within one object but allows the name on another", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", {
          ports: [buildPort("supply", " Supply "), buildPort("return", "Return")],
        }),
        buildNode("other", { ports: [buildPort("supply", "Supply")] }),
      ]),
    });
    const snapshot = editor.getSnapshot();

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "return",
          patch: { name: "  Supply  " },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.DUPLICATE_PORT_NAME },
    });
    expect(editor.getSnapshot()).toBe(snapshot);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "other",
          portId: "supply",
          patch: { name: "Return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
  });

  it("preserves legacy duplicate names, allows description edits, and resolves one explicitly", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", {
          ports: [buildPort("a", "Legacy"), buildPort("b", "Legacy")],
        }),
      ]),
    });
    expect(labels(editor)?.map(({ name }) => name)).toEqual(["Legacy", "Legacy"]);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "a",
          patch: { description: "Kept conflict" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(labels(editor)?.map(({ name }) => name)).toEqual(["Legacy", "Legacy"]);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "a",
          patch: { name: "Resolved" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(labels(editor)?.map(({ name }) => name)).toEqual(["Resolved", "Legacy"]);
  });
});
