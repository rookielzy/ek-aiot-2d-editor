import { describe, expect, it, vi } from "vitest";

import {
  ConnectionPortCommandErrorCode,
  createAddInstanceConnectionPortCommand,
  createDefaultConnectionPortCatalog,
  createDeleteInstanceConnectionPortCommand,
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

const CUSTOM_CATALOG = {
  categories: [
    { id: "process-piping", label: "工艺管道" },
    { id: "historical-loop", label: "历史回路" },
  ],
  media: [
    { id: "water", label: "水" },
    { id: "steam", label: "蒸汽" },
  ],
} as const;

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
    dataSources: { connections: {}, bindings: {} },
  };
}

function labels(editor: ReturnType<typeof createHeadlessEditor>, nodeId = "equipment") {
  return editor
    .getSnapshot()
    .document.nodes.find((node) => node.id === nodeId)
    ?.connectionPorts?.map(({ id, name, description }) => ({ id, name, description }));
}

function port(editor: ReturnType<typeof createHeadlessEditor>, nodeId = "equipment") {
  return editor.getSnapshot().document.nodes.find((node) => node.id === nodeId)
    ?.connectionPorts?.[0];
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
    expect(exported.schemaVersion).toBe(4);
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
  ] as const)("rejects %s add input without changing the document", (label, port) => {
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
      domainError: {
        code:
          label === "unsupported medium"
            ? ConnectionPortCommandErrorCode.UNSUPPORTED_MEDIUM
            : ConnectionPortCommandErrorCode.INVALID_PORT_INPUT,
      },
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

  it("updates unoccupied local geometry as independent undoable commands", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("supply", "Supply")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { position: { x: 0.25, y: 0.75 } },
        }),
      ),
    ).toEqual({ status: "changed", output: { nodeId: "equipment", portId: "supply" } });
    expect(port(editor)).toMatchObject({
      position: { x: 0.25, y: 0.75 },
      outward: { x: 1, y: 0 },
    });

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { outward: { x: 3, y: 4 } },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(port(editor)).toMatchObject({
      position: { x: 0.25, y: 0.75 },
      outward: { x: 0.6, y: 0.8 },
    });
    expect(editor.getSnapshot()).toMatchObject({ revision: 2, documentRevision: 2 });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(port(editor)).toMatchObject({
      position: { x: 0.25, y: 0.75 },
      outward: { x: 1, y: 0 },
    });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(port(editor)).toMatchObject({ position: { x: 0.5, y: 0.5 } });
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(port(editor)).toMatchObject({ position: { x: 0.25, y: 0.75 } });
  });

  it.each([
    ["non-finite position", { position: { x: Number.NaN, y: 0.5 } }],
    ["position below range", { position: { x: -0.01, y: 0.5 } }],
    ["position above range", { position: { x: 0.5, y: 1.01 } }],
    ["non-finite direction", { outward: { x: Number.POSITIVE_INFINITY, y: 1 } }],
    ["zero direction", { outward: { x: 0, y: 0 } }],
  ] as const)("rejects %s geometry without observable effects", (_label, patch) => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("supply", "Supply")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch,
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.INVALID_PORT_INPUT },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("treats canonical geometry equality as a no-op", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("supply", "Supply")] }),
      ]),
    });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { position: { x: 0.5, y: 0.5 }, outward: { x: 2, y: 0 } },
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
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
    const legacyPorts = [buildPort("a", "Legacy"), buildPort("b", "Legacy")];
    legacyPorts[0]!.medium = "retired-fluid";
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", {
          ports: legacyPorts,
        }),
      ]),
    });
    expect(labels(editor)?.map(({ name }) => name)).toEqual(["Legacy", "Legacy"]);

    const exported = editor.exportDocument();
    const parsed = parseEditorDocumentJson(JSON.stringify(exported));
    expect(parsed).toEqual({ ok: true, value: exported });
    if (!parsed.ok) throw new Error("Expected legacy port document to parse");
    const reloaded = createHeadlessEditor({ initialDocument: parsed.value });
    expect(reloaded.exportDocument().nodes[0]?.connectionPorts).toEqual(legacyPorts);
    expect(reloaded.exportDocument().nodes[0]?.connectionPorts?.[0]?.medium).toBe("retired-fluid");
    expect(reloaded.exportDocument().nodes[0]?.connectionPorts?.[1]).not.toHaveProperty("medium");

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

  it("adds a custom catalog medium by stable ID and omits an unspecified medium", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment")]),
    });

    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: [],
          catalog: CUSTOM_CATALOG,
          port: {
            name: "Steam supply",
            role: "outlet",
            medium: "steam",
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]).toMatchObject({
      medium: "steam",
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: [],
          catalog: createDefaultConnectionPortCatalog(),
          port: {
            name: "Generic supply",
            role: "outlet",
            medium: null,
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]).not.toHaveProperty("medium");
  });

  it("updates unoccupied semantics as independent undoable commands while preserving history IDs", () => {
    const historicalPort = buildPort("legacy", "Legacy");
    historicalPort.category = "historical-loop";
    historicalPort.medium = "retired-fluid";
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment", { ports: [historicalPort] })]),
    });

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "legacy",
          catalog: CUSTOM_CATALOG,
          patch: { description: "Preserve taxonomy" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]).toMatchObject({
      category: "historical-loop",
      medium: "retired-fluid",
    });

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "legacy",
          catalog: CUSTOM_CATALOG,
          patch: { role: "outlet" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "legacy",
          catalog: CUSTOM_CATALOG,
          patch: { medium: "steam" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "legacy",
          catalog: CUSTOM_CATALOG,
          patch: { category: "process-piping" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.getSnapshot()).toMatchObject({ revision: 4, documentRevision: 4 });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]).toMatchObject({
      role: "outlet",
      category: "process-piping",
      medium: "steam",
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]?.category).toBe(
      "historical-loop",
    );
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]?.medium).toBe("retired-fluid");
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]?.role).toBe("bidirectional");
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]?.role).toBe("outlet");
  });

  it("clears medium without a placeholder and treats equal semantics as a no-op", () => {
    const port = buildPort("supply", "Supply");
    port.role = "outlet";
    port.medium = "water";
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("equipment", { ports: [port] })]),
    });

    const before = editor.getSnapshot();
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { role: "outlet", category: "process-piping", medium: "water" },
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          patch: { medium: null },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]).not.toHaveProperty("medium");
  });

  it.each([
    ["invalid role", { role: "source" }, ConnectionPortCommandErrorCode.INVALID_PORT_INPUT],
    [
      "unsupported category",
      { category: "electrical" },
      ConnectionPortCommandErrorCode.UNSUPPORTED_CATEGORY,
    ],
    [
      "unsupported medium",
      { medium: "retired-fluid" },
      ConnectionPortCommandErrorCode.UNSUPPORTED_MEDIUM,
    ],
    ["empty medium placeholder", { medium: "" }, ConnectionPortCommandErrorCode.UNSUPPORTED_MEDIUM],
  ] as const)("rejects %s semantic edits atomically", (_label, patch, code) => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("supply", "Supply")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "supply",
          catalog: CUSTOM_CATALOG,
          patch: patch as Parameters<typeof createUpdateInstanceConnectionPortCommand>[0]["patch"],
        }),
      ),
    ).toMatchObject({ status: "failed", domainError: { code } });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("rejects semantic edits on an occupied port without observable effects", () => {
    const source = buildNode("source", { ports: [buildPort("supply", "Supply")] });
    const target = buildNode("target", { ports: [buildPort("return", "Return")] });
    source.connectionPorts![0]!.role = "outlet";
    source.connectionPorts![0]!.position = { x: 1, y: 0.5 };
    target.connectionPorts![0]!.role = "inlet";
    target.connectionPorts![0]!.position = { x: 0, y: 0.5 };
    target.visual.x = 320;
    const editor = createHeadlessEditor({ initialDocument: buildDocument([source, target]) });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "source", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    const before = editor.getSnapshot();

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "source",
          portId: "supply",
          patch: { role: "outlet" },
        }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: { code: ConnectionPortCommandErrorCode.OCCUPIED_PORT },
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("atomically moves an occupied port and reroutes its connection through one history entry", () => {
    const source = buildNode("source", { ports: [buildPort("supply", "Supply")] });
    const target = buildNode("target", { ports: [buildPort("return", "Return")] });
    source.connectionPorts![0]!.role = "outlet";
    source.connectionPorts![0]!.position = { x: 1, y: 0.5 };
    target.connectionPorts![0]!.role = "inlet";
    target.connectionPorts![0]!.position = { x: 0, y: 0.5 };
    target.visual.x = 320;
    const editor = createHeadlessEditor({ initialDocument: buildDocument([source, target]) });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "source", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;
    const routeBefore = before.nodes.find((node) => node.id === connection.routeNodeId)!;
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "source",
          portId: "supply",
          patch: { position: { x: 0.75, y: 0.25 } },
        }),
      ),
    ).toMatchObject({
      status: "changed",
      output: {
        nodeId: "source",
        portId: "supply",
        affectedConnectionIds: [connection.id],
        affectedRouteNodeIds: [connection.routeNodeId],
      },
    });

    const after = editor.exportDocument();
    expect(after.nodes.find((node) => node.id === "source")?.connectionPorts?.[0]).toMatchObject({
      position: { x: 0.75, y: 0.25 },
      outward: { x: 1, y: 0 },
    });
    const routeAfter = after.nodes.find((node) => node.id === connection.routeNodeId)!;
    expect(routeAfter.id).toBe(routeBefore.id);
    expect(routeAfter.geometryData).not.toEqual(routeBefore.geometryData);
    expect(editor.getSnapshot()).toMatchObject({
      documentRevision: 2,
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(documentListener).toHaveBeenCalledTimes(1);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("atomically redirects an occupied port and preserves its position", () => {
    const source = buildNode("source", { ports: [buildPort("supply", "Supply")] });
    const target = buildNode("target", { ports: [buildPort("return", "Return")] });
    source.connectionPorts![0]!.role = "outlet";
    source.connectionPorts![0]!.position = { x: 1, y: 0.5 };
    target.connectionPorts![0]!.role = "inlet";
    target.connectionPorts![0]!.position = { x: 0, y: 0.5 };
    target.visual.x = 320;
    const editor = createHeadlessEditor({ initialDocument: buildDocument([source, target]) });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "source", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    const before = editor.exportDocument();
    const connection = before.topologicalConnections[0]!;

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "source",
          portId: "supply",
          patch: { outward: { x: 0, y: 2 } },
        }),
      ),
    ).toMatchObject({
      status: "changed",
      output: {
        affectedConnectionIds: [connection.id],
        affectedRouteNodeIds: [connection.routeNodeId],
      },
    });

    const after = editor.exportDocument();
    expect(after.nodes.find((node) => node.id === "source")?.connectionPorts?.[0]).toMatchObject({
      position: { x: 1, y: 0.5 },
      outward: { x: 0, y: 1 },
    });
    expect(
      after.nodes.find((node) => node.id === connection.routeNodeId)?.geometryData,
    ).not.toEqual(before.nodes.find((node) => node.id === connection.routeNodeId)?.geometryData);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it("rolls back an occupied port geometry update when no route can be generated", () => {
    const source = buildNode("source", { ports: [buildPort("supply", "Supply")] });
    const target = buildNode("target", { ports: [buildPort("return", "Return")] });
    const blocker = buildNode("blocker");
    source.connectionPorts![0]!.role = "outlet";
    source.connectionPorts![0]!.position = { x: 1, y: 0.5 };
    target.connectionPorts![0]!.role = "inlet";
    target.connectionPorts![0]!.position = { x: 0, y: 0.5 };
    target.visual.x = 320;
    blocker.visual.x = 119;
    blocker.visual.y = 19;
    blocker.visual.width = 2;
    blocker.visual.height = 2;
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([source, target, blocker]),
      initialSession: { selectedNodeIds: ["source"] },
    });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "source", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.setSelectedNodeIds(["source"])).toBe(true);
    expect(editor.copySelectedNodes()).toMatchObject({ status: "copied" });
    const before = editor.getSnapshot();
    const listener = vi.fn();
    const documentListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(documentListener);

    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "source",
          portId: "supply",
          patch: { position: { x: 1, y: 0.25 } },
        }),
      ),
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
      documentRevision: 1,
      session: {
        selectedNodeIds: ["source"],
        clipboard: { nodes: [expect.objectContaining({ id: "source" })] },
      },
      capabilities: { canUndo: true, canRedo: false },
    });
    expect(listener).not.toHaveBeenCalled();
    expect(documentListener).not.toHaveBeenCalled();
  });

  it("deletes material-snapshot and author-created ports with one undoable history entry", () => {
    const issuedPortId = "author-port";
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
      issuedPortId as ReturnType<typeof crypto.randomUUID>,
    );
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([
        buildNode("equipment", { ports: [buildPort("material-port", "Material port")] }),
      ]),
      initialSession: { selectedNodeIds: ["equipment"] },
    });

    expect(
      editor.execute(
        createAddInstanceConnectionPortCommand({
          nodeId: "equipment",
          existingPortIds: ["material-port"],
          port: {
            name: "Author port",
            role: "inlet",
            position: { x: 0, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        }),
      ),
    ).toMatchObject({ status: "changed", output: { portId: issuedPortId } });
    editor.resetDocument(editor.exportDocument(), {
      lifecycleType: "reset",
      reason: "seed-author-port",
    });

    expect(
      editor.execute(
        createDeleteInstanceConnectionPortCommand({
          nodeId: "equipment",
          portId: "material-port",
        }),
      ),
    ).toEqual({
      status: "changed",
      output: { nodeId: "equipment", portId: "material-port" },
    });
    expect(labels(editor)).toEqual([
      { id: issuedPortId, name: "Author port", description: undefined },
    ]);
    expect(editor.getSnapshot()).toMatchObject({
      revision: 3,
      documentRevision: 2,
      capabilities: { canUndo: true, canRedo: false },
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(labels(editor)?.map(({ id }) => id)).toEqual(["material-port", issuedPortId]);
    expect(editor.getSnapshot().capabilities).toMatchObject({ canUndo: false, canRedo: true });
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(labels(editor)?.map(({ id }) => id)).toEqual([issuedPortId]);

    expect(
      editor.execute(
        createDeleteInstanceConnectionPortCommand({ nodeId: "equipment", portId: issuedPortId }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.exportDocument().nodes[0]).not.toHaveProperty("connectionPorts");

    const reloaded = createHeadlessEditor({ initialDocument: editor.exportDocument() });
    expect(reloaded.exportDocument().nodes[0]).not.toHaveProperty("connectionPorts");
    const refreshedMaterial: MaterialItem = {
      type: "rect",
      name: "Refreshed equipment",
      category: "basic_shape",
      thumbnail: "",
      defaultVisual: { width: 120, height: 80, renderType: "rect" },
      connectionPorts: [buildPort("material-port", "Restored material port")],
    };
    expect(reloaded.setMaterials([refreshedMaterial])).toBe(true);
    expect(reloaded.exportDocument().nodes[0]).not.toHaveProperty("connectionPorts");
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]?.connectionPorts?.[0]?.id).toBe(issuedPortId);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().nodes[0]).not.toHaveProperty("connectionPorts");
  });

  it.each([
    ["missing object", "missing", "port", ConnectionPortCommandErrorCode.OBJECT_NOT_FOUND],
    ["missing port", "equipment", "missing", ConnectionPortCommandErrorCode.PORT_NOT_FOUND],
    ["ineligible object", "text", "port", ConnectionPortCommandErrorCode.INELIGIBLE_OBJECT],
  ] as const)(
    "rejects delete for %s without observable effects",
    (_label, nodeId, portId, code) => {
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
      const before = editor.getSnapshot();

      expect(
        editor.execute(createDeleteInstanceConnectionPortCommand({ nodeId, portId })),
      ).toMatchObject({ status: "failed", domainError: { code } });
      expect(editor.getSnapshot()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
    },
  );

  it("allows occupied labels but rejects occupied deletion without any side effects", () => {
    const source = buildNode("source", { ports: [buildPort("supply", "Supply")] });
    const target = buildNode("target", { ports: [buildPort("return", "Return")] });
    source.connectionPorts![0]!.role = "outlet";
    source.connectionPorts![0]!.position = { x: 1, y: 0.5 };
    target.connectionPorts![0]!.role = "inlet";
    target.connectionPorts![0]!.position = { x: 0, y: 0.5 };
    target.visual.x = 320;
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([source, target]),
      initialSession: { selectedNodeIds: ["source"] },
    });
    expect(
      editor.execute(
        createTopologyConnectionCommand({
          source: { nodeId: "source", portId: "supply" },
          target: { nodeId: "target", portId: "return" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(
      editor.execute(
        createUpdateInstanceConnectionPortCommand({
          nodeId: "source",
          portId: "supply",
          patch: { name: "Renamed", description: "Still connected" },
        }),
      ),
    ).toMatchObject({ status: "changed" });
    expect(editor.setSelectedNodeIds(["source"])).toBe(true);
    expect(editor.copySelectedNodes()).toMatchObject({ status: "copied" });
    const listener = vi.fn();
    editor.subscribe(listener);
    const before = editor.getSnapshot();
    const historyBefore = editor.getResolvedHistoryTargets();

    expect(
      editor.execute(
        createDeleteInstanceConnectionPortCommand({ nodeId: "source", portId: "supply" }),
      ),
    ).toMatchObject({
      status: "failed",
      domainError: {
        code: ConnectionPortCommandErrorCode.OCCUPIED_PORT,
        details: { nodeId: "source", portId: "supply" },
      },
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getResolvedHistoryTargets()).toEqual(historyBefore);
    expect(editor.exportDocument().topologicalConnections).toHaveLength(1);
    expect(
      editor.exportDocument().nodes.find((node) => node.type === "connection_route"),
    ).toBeDefined();
    expect(listener).not.toHaveBeenCalled();
  });
});
