import { describe, expect, it, vi } from "vitest";

import { issueDocumentCommand } from "../../commands/commandIssuer";
import { EditorTool } from "../../types/interaction";
import {
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../../types/schema";
import { createHeadlessEditor } from "../editor";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: `Node ${id}`,
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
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
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildDocument(nodes: NodeInstance[] = []): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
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
    dataSources: { connections: {}, bindings: {} },
  };
}

function buildMaterial(name: string): MaterialItem {
  return {
    type: "rect",
    name,
    category: "basic_shape",
    thumbnail: "rect.png",
    defaultVisual: { width: 100, height: 80, renderType: "rect" },
  };
}

function issueMergedGridCommand(size: number) {
  return issueDocumentCommand(
    {
      type: "canvas.merged-grid",
      merge: { group: "canvas-grid", targetKey: "canvas" },
    },
    { size },
    (draft, intent) => {
      draft.canvas.grid.size = intent.size;
      return {};
    },
  );
}

describe("HeadlessEditor session facade", () => {
  it("publishes actual session changes once, treats no-ops exactly, and breaks merge chains", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument(), now: () => 100 });
    const listener = vi.fn();
    editor.subscribe(listener);

    expect(editor.execute(issueMergedGridCommand(25))).toEqual({ status: "changed" });
    listener.mockClear();
    const beforeSession = editor.getSnapshot();
    expect(editor.setSnappingEnabled(true)).toBe(true);
    expect(editor.getSnapshot()).not.toBe(beforeSession);
    expect(editor.getSnapshot().revision).toBe(2);
    expect(listener).toHaveBeenCalledTimes(1);

    listener.mockClear();
    const beforeNoOp = editor.getSnapshot();
    expect(editor.setSnappingEnabled(true)).toBe(false);
    expect(editor.setSnappingThresholdPx(Number.NaN)).toBe(false);
    expect(editor.getSnapshot()).toBe(beforeNoOp);
    expect(listener).not.toHaveBeenCalled();

    expect(editor.execute(issueMergedGridCommand(26))).toEqual({ status: "changed" });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("exposes an explicit merge barrier without publishing a view change", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument(), now: () => 100 });
    expect(editor.execute(issueMergedGridCommand(25))).toEqual({ status: "changed" });
    const listener = vi.fn();
    editor.subscribe(listener);
    const before = editor.getSnapshot();

    editor.breakMerge();
    expect(editor.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(editor.execute(issueMergedGridCommand(26))).toEqual({ status: "changed" });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(25);
  });

  it("coordinates selection, tool, snapping, and material actions through readonly snapshots", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a"), buildNode("node-b")]),
    });

    expect(editor.setSelectedNodeIds(["node-a", "missing", "node-a"])).toBe(true);
    expect(editor.setActiveTool(EditorTool.DRAW_PIPE)).toBe(true);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
    expect(editor.setActiveTool(EditorTool.SELECT)).toBe(true);
    expect(editor.setSelectedNodeIds(["node-b"])).toBe(true);
    expect(editor.clearSelection()).toBe(true);
    expect(editor.clearSelection()).toBe(false);
    expect(editor.setSnappingThresholdPx(100)).toBe(true);
    expect(editor.getSnapshot().session.snapping.thresholdPx).toBe(32);

    const material = buildMaterial("source");
    material.connectionPorts = [
      {
        id: "outlet",
        name: " Outlet ",
        role: "outlet",
        category: " process-pipe ",
        position: { x: 1, y: 0.5 },
        outward: { x: 3, y: 4 },
      },
    ];
    expect(editor.setMaterials([material])).toBe(true);
    material.name = "mutated";
    expect(editor.getSnapshot().session.materials[0]?.name).toBe("source");
    expect(editor.getSnapshot().session.materials[0]?.connectionPorts?.[0]).toMatchObject({
      name: "Outlet",
      category: "process-pipe",
      outward: { x: 0.6, y: 0.8 },
    });

    const invalidMaterial = buildMaterial("invalid");
    invalidMaterial.connectionPorts = [
      {
        id: "zero",
        name: "Zero",
        role: "outlet",
        category: "process-pipe",
        position: { x: 1, y: 0.5 },
        outward: { x: 0, y: 0 },
      },
    ];
    expect(() => editor.setMaterials([invalidMaterial])).toThrow(
      /materials\[0\]\.connectionPorts\[0\]\.outward/,
    );
  });

  it("treats successful equal copy as a merge barrier without notifying", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a")]),
      initialSession: { selectedNodeIds: ["node-a"] },
      now: () => 100,
    });
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    expect(editor.execute(issueMergedGridCommand(25))).toEqual({ status: "changed" });
    const listener = vi.fn();
    editor.subscribe(listener);
    const beforeEqualCopy = editor.getSnapshot();

    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: false });
    expect(editor.getSnapshot()).toBe(beforeEqualCopy);
    expect(listener).not.toHaveBeenCalled();

    expect(editor.execute(issueMergedGridCommand(26))).toEqual({ status: "changed" });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(25);
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("keeps a true copy no-op from changing snapshot or merge context", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a")]),
      now: () => 100,
    });
    expect(editor.execute(issueMergedGridCommand(25))).toEqual({ status: "changed" });
    const beforeCopy = editor.getSnapshot();
    expect(editor.copySelectedNodes()).toEqual({ status: "no-op", changed: false });
    expect(editor.getSnapshot()).toBe(beforeCopy);
    expect(editor.execute(issueMergedGridCommand(26))).toEqual({ status: "changed" });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(24);
  });

  it("coalesces paste selection and paste count into its single final notification", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a")]),
      initialSession: { selectedNodeIds: ["node-a"] },
    });
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const views: ReturnType<typeof editor.getSnapshot>[] = [];
    const order: string[] = [];
    editor.subscribeDocumentChanges(() => order.push("document"));
    editor.subscribe(() => {
      order.push("view");
      views.push(editor.getSnapshot());
    });

    const result = editor.pasteClipboard();
    expect(result.status).toBe("changed");
    if (result.status !== "changed") throw new Error("Expected changed paste");
    expect(result.output?.nodeIds).toHaveLength(1);
    expect(views).toHaveLength(1);
    expect(views[0]?.session.selectedNodeIds).toEqual(result.output?.nodeIds);
    expect(views[0]?.session.clipboard.pasteCount).toBe(1);
    expect(views[0]?.revision).toBe(2);
    expect(views[0]?.documentRevision).toBe(1);
    expect(order).toEqual(["document", "view"]);
  });

  it("preserves the full session and snapshot for empty paste", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const before = editor.getSnapshot();
    expect(editor.pasteClipboard()).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("preserves clipboard, selection, and snapshot when paste execution fails", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a")]),
      initialSession: { selectedNodeIds: ["node-a"] },
      now: () => {
        throw new Error("clock unavailable");
      },
    });
    expect(editor.copySelectedNodes()).toEqual({ status: "copied", changed: true });
    const before = editor.getSnapshot();

    expect(editor.pasteClipboard()).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toBe(before.session);
  });

  it("returns detached document exports and rejects session reentry from listeners", () => {
    const diagnostics = vi.fn();
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a")]),
      onListenerError: diagnostics,
    });
    const exported = editor.exportDocument();
    exported.nodes[0]!.name = "export-mutated";
    expect(editor.getSnapshot().document.nodes[0]?.name).toBe("Node node-a");

    const nestedResults: unknown[] = [];
    editor.subscribe(() => {
      nestedResults.push(
        editor.setSelectedNodeIds(["node-a"]),
        editor.setActiveTool(EditorTool.DRAW_PIPE),
        editor.setMaterials([buildMaterial("nested")]),
        editor.copySelectedNodes(),
      );
      throw new Error("session listener failed");
    });

    expect(editor.setSnappingEnabled(true)).toBe(true);
    expect(nestedResults).toEqual([false, false, false, { status: "no-op", changed: false }]);
    expect(editor.getSnapshot().session).toMatchObject({
      selectedNodeIds: [],
      activeTool: EditorTool.SELECT,
      materials: [],
      snapping: { enabled: true },
    });
    expect(diagnostics).toHaveBeenCalledTimes(1);
  });
});
