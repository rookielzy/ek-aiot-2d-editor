import { describe, expect, it, vi } from "vitest";

import * as packageRoot from "../../index";
import { MaterialCategory } from "../../types/schema";
import type { MaterialItem, NodeInstance } from "../../types/schema";
import * as commandApi from "../index";
import {
  CommandManager,
  createAddNodeFromMaterialCommand,
  createSetNodeDeviceInfoCommand,
  createSetNodeTextCommand,
  createSetNodesNameCommand,
  createSetNodesTextCommand,
} from "../index";
import { buildDocument, buildNode } from "./command-manager.fixtures";

function buildMaterial(
  params: Pick<MaterialItem, "type" | "name"> & Partial<MaterialItem>,
): MaterialItem {
  return {
    type: params.type,
    name: params.name,
    category: params.category ?? MaterialCategory.BASIC_SHAPE,
    thumbnail: params.thumbnail ?? "",
    defaultVisual: {
      width: params.defaultVisual?.width ?? 160,
      height: params.defaultVisual?.height ?? 96,
      renderType: params.defaultVisual?.renderType ?? "rect",
      src: params.defaultVisual?.src,
    },
  };
}

function buildRectNode(id: string, zIndex = 0): NodeInstance {
  return {
    ...buildNode(id),
    type: "rect",
    name: `Rect ${id}`,
    visual: {
      ...buildNode(id).visual,
      zIndex,
      fill: "#0ea5e9",
    },
  };
}

function mockRandomUUID(value: string) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  return vi.spyOn(crypto, "randomUUID").mockReturnValue(value as UUID);
}

describe("node content commands", () => {
  it("freezes material intent, allocates identity at factory time, and resolves z-index at execute", () => {
    const material = buildMaterial({ type: "rect", name: "Original material" });
    const random = mockRandomUUID("node-created");
    const command = createAddNodeFromMaterialCommand({
      material,
      dropWorld: { x: 200, y: 160 },
    });

    expect(random).toHaveBeenCalledTimes(1);
    expect(command).toEqual({ type: "node.add-from-material" });
    expect(command).not.toHaveProperty("merge");

    material.type = "circle";
    material.name = "Mutated material";
    material.defaultVisual.width = 999;
    material.defaultVisual.height = 888;

    const initialDocument = buildDocument();
    initialDocument.nodes = [buildRectNode("seed-low", 2), buildRectNode("seed-high", 9)];
    const manager = new CommandManager(initialDocument, { now: () => 100 });
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    random.mockClear();

    const result = manager.execute(command);
    expect(result).toEqual({
      status: "changed",
      output: { nodeId: "node-created" },
      selectionHint: { kind: "replace", nodeIds: ["node-created"] },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "changed" ? result.output : undefined)).toBe(true);
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 1,
      canUndo: true,
      canRedo: false,
    });
    expect(manager.getSnapshot().document.nodes.at(-1)).toMatchObject({
      id: "node-created",
      type: "rect",
      name: "Original material",
      visual: {
        x: 120,
        y: 112,
        width: 160,
        height: 96,
        zIndex: 10,
        fill: "#0ea5e9",
      },
    });
    expect(events).toHaveBeenCalledTimes(1);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.some((node) => node.id === "node-created")).toBe(
      false,
    );
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.at(-1)?.id).toBe("node-created");
    expect(random).not.toHaveBeenCalled();
  });

  it("snapshots canonical material connection ports into the created node", () => {
    const material = buildMaterial({ type: "pump", name: "Pump" });
    material.connectionPorts = [
      {
        id: "outlet",
        name: " Discharge ",
        role: "outlet",
        category: " water ",
        position: { x: 1, y: 0.5 },
        outward: { x: 3, y: 4 },
      },
    ];
    mockRandomUUID("node-with-port");
    const command = createAddNodeFromMaterialCommand({
      material,
      dropWorld: { x: 200, y: 160 },
    });

    material.connectionPorts[0]!.name = "Mutated material";
    const manager = new CommandManager(buildDocument());
    expect(manager.execute(command)).toMatchObject({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.connectionPorts).toEqual([
      {
        id: "outlet",
        name: "Discharge",
        role: "outlet",
        category: "water",
        position: { x: 1, y: 0.5 },
        outward: { x: 0.6, y: 0.8 },
      },
    ]);
  });

  it("uses multiline fallback and minimum sizes while treating non-finite drops as inert", () => {
    const random = mockRandomUUID("node-multiline");
    const material = buildMaterial({
      type: "text_multi",
      name: "Material label",
      defaultVisual: { width: Number.NaN, height: Number.POSITIVE_INFINITY, renderType: "text" },
    });
    const manager = new CommandManager(buildDocument());

    expect(
      manager.execute(
        createAddNodeFromMaterialCommand({
          material,
          dropWorld: { x: 100, y: 80 },
          textMultiFallback: "Line one\nLine two",
        }),
      ),
    ).toEqual({
      status: "changed",
      output: { nodeId: "node-multiline" },
      selectionHint: { kind: "replace", nodeIds: ["node-multiline"] },
    });
    expect(manager.getSnapshot().document.nodes[0]).toMatchObject({
      name: "Line one\nLine two",
      visual: { x: 96, y: 76, width: 8, height: 8 },
    });

    random.mockReturnValue("node-inert" as ReturnType<typeof crypto.randomUUID>);
    expect(
      manager.execute(
        createAddNodeFromMaterialCommand({
          material,
          dropWorld: { x: Number.NaN, y: 80 },
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot().document.nodes).toHaveLength(1);
  });

  it("rejects malformed material structure before allocating a node identity", () => {
    const malformedType = buildMaterial({ type: "rect", name: "Type" });
    Reflect.set(malformedType, "type", 42);
    const malformedName = buildMaterial({ type: "rect", name: "Name" });
    Reflect.set(malformedName, "name", false);
    const missingVisual = buildMaterial({ type: "rect", name: "Visual" });
    Reflect.set(missingVisual, "defaultVisual", null);
    const malformedWidth = buildMaterial({ type: "rect", name: "Width" });
    Reflect.set(malformedWidth.defaultVisual, "width", "wide");
    const random = mockRandomUUID("unused-node-id");

    for (const material of [malformedType, malformedName, missingVisual, malformedWidth]) {
      expect(() =>
        createAddNodeFromMaterialCommand({
          material,
          dropWorld: { x: 100, y: 80 },
        }),
      ).toThrowError(TypeError);
    }
    expect(random).not.toHaveBeenCalled();
  });

  it("keeps the exact redo snapshot for add collisions and inert/missing node intents", () => {
    mockRandomUUID("node-existing");
    const initialDocument = buildDocument();
    initialDocument.nodes = [buildRectNode("node-existing")];
    const manager = new CommandManager(initialDocument);
    expect(
      manager.execute(
        createSetNodeDeviceInfoCommand({
          nodeId: "node-existing",
          deviceId: "device-1",
          deviceName: "Device",
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();

    const noOps = [
      createAddNodeFromMaterialCommand({
        material: buildMaterial({ type: "rect", name: "Collision" }),
        dropWorld: { x: 20, y: 20 },
      }),
      createSetNodeTextCommand("missing", "text"),
      createSetNodeTextCommand("node-existing", "not a text node"),
      createSetNodeDeviceInfoCommand({
        nodeId: "missing",
        deviceId: "device-1",
        deviceName: "Device",
      }),
      createSetNodeDeviceInfoCommand({
        nodeId: "node-existing",
        deviceId: "",
        deviceName: "Ignored",
      }),
    ];

    for (const command of noOps) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
  });

  it("sets text only on text nodes, accepts empty text, and supports undo/redo", () => {
    const initialDocument = buildDocument();
    initialDocument.nodes = [buildNode("text-node"), buildRectNode("rect-node")];
    const manager = new CommandManager(initialDocument);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);

    const command = createSetNodeTextCommand("text-node", "");
    expect(command).toEqual({ type: "node.set-text" });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("");
    expect(manager.getSnapshot().documentRevision).toBe(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("Node text-node");
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("");
  });

  it("sets the same text on multiple explicit text targets in one history entry", () => {
    const initialDocument = buildDocument();
    initialDocument.nodes = [buildNode("text-a"), buildNode("text-b"), buildRectNode("rect")];
    const manager = new CommandManager(initialDocument);

    expect(manager.execute(createSetNodesTextCommand(["text-b", "text-a"], "Shared"))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot().document.nodes.map((node) => node.name)).toEqual([
      "Shared",
      "Shared",
      "Rect rect",
    ]);
    expect(manager.getSnapshot().documentRevision).toBe(1);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.name)).toEqual([
      "Node text-a",
      "Node text-b",
      "Rect rect",
    ]);
  });

  it("sets the same name on explicit nodes of any type in one history entry", () => {
    const initialDocument = buildDocument();
    initialDocument.nodes = [buildNode("text"), buildRectNode("rect")];
    const manager = new CommandManager(initialDocument);

    const command = createSetNodesNameCommand(["rect", "text"], "Shared name");
    expect(command).toEqual({ type: "nodes.set-name" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.name)).toEqual([
      "Shared name",
      "Shared name",
    ]);
    expect(manager.getSnapshot().documentRevision).toBe(1);
    expect(manager.execute(createSetNodesNameCommand(["text", "rect"], "Shared name"))).toEqual({
      status: "no-op",
    });
    expect(manager.getSnapshot().documentRevision).toBe(1);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.name)).toEqual([
      "Node text",
      "Rect rect",
    ]);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.name)).toEqual([
      "Shared name",
      "Shared name",
    ]);
    expect(manager.execute(createSetNodesNameCommand(["missing"], "Missing"))).toEqual({
      status: "no-op",
    });
  });

  it("normalizes and isolates device info, including the unbound shape", () => {
    const initialDocument = buildDocument();
    initialDocument.nodes = [buildRectNode("node-1")];
    const manager = new CommandManager(initialDocument);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const input = { nodeId: "node-1", deviceId: "  dev-1  ", deviceName: "  Device  " };
    const command = createSetNodeDeviceInfoCommand(input);
    input.deviceId = "mutated";
    input.deviceName = "mutated";

    expect(command).toEqual({ type: "node.set-device-info" });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "dev-1",
      deviceName: "Device",
    });
    expect(manager.getSnapshot().documentRevision).toBe(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: false,
    });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "dev-1",
      deviceName: "Device",
    });

    expect(
      manager.execute(
        createSetNodeDeviceInfoCommand({
          nodeId: "node-1",
          deviceId: "   ",
          deviceName: "ignored",
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.deviceInfo).toEqual({
      isBound: false,
    });
  });

  it("rejects blank target identities before command issuance", () => {
    expect(() => createSetNodeTextCommand("   ", "text")).toThrowError(TypeError);
    expect(() => createSetNodeTextCommand(42 as unknown as string, "text")).toThrowError(
      "Invalid Node ID: expected a non-blank identity",
    );
    expect(() =>
      createSetNodeDeviceInfoCommand({ nodeId: "", deviceId: "device", deviceName: "Device" }),
    ).toThrowError(TypeError);
  });

  it("exports node factories through commands and the package root", () => {
    expect(commandApi).toHaveProperty("createAddNodeFromMaterialCommand");
    expect(commandApi).toHaveProperty("createSetNodeTextCommand");
    expect(commandApi).toHaveProperty("createSetNodesNameCommand");
    expect(commandApi).toHaveProperty("createUpdateInstanceConnectionPortCommand");
    expect(commandApi).toHaveProperty("createSetNodeDeviceInfoCommand");
    expect(commandApi).not.toHaveProperty("resolveNodesWithAddedMaterial");
    expect(commandApi).not.toHaveProperty("resolveNodesWithText");
    expect(commandApi).not.toHaveProperty("resolveNodesWithDeviceInfo");
    expect(packageRoot).toHaveProperty("createAddNodeFromMaterialCommand");
    expect(packageRoot).toHaveProperty("createSetNodeTextCommand");
    expect(packageRoot).toHaveProperty("createSetNodesNameCommand");
    expect(packageRoot).toHaveProperty("createUpdateInstanceConnectionPortCommand");
    expect(packageRoot).toHaveProperty("createSetNodeDeviceInfoCommand");
  });
});
