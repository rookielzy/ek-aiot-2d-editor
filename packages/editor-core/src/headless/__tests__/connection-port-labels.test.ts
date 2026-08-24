import { describe, expect, it, vi } from "vitest";

import {
  ConnectionPortCommandErrorCode,
  createHeadlessEditor,
  createUpdateInstanceConnectionPortCommand,
  EditorSchemaVersion,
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
