import { describe, expect, it } from "vitest";

import {
  createHeadlessEditor,
  createDeleteNodesCommand,
  createRemoveCanvasUnderlayCommand,
  createReplaceDocumentCommand,
  createSetCanvasUnderlayCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetGridSizeCommand,
  createUpdateCanvasSettingsCommand,
  createUpdateCanvasUnderlayCommand,
} from "../../index";
import type { NodeInstance } from "../../types/schema";
import { buildDocument, buildNode } from "./command-manager.fixtures";

const a3Landscape = {
  src: "asset://floor-1.pdf",
  page: 1,
  pageSize: { width: 1190.55, height: 841.89 },
  fileName: "floor-1.pdf",
};

const a4Portrait = {
  src: "asset://floor-2.pdf",
  page: 3,
  pageSize: { width: 595.28, height: 841.89 },
};

function placedNode(id: string, visual: Partial<NodeInstance["visual"]>): NodeInstance {
  const node = buildNode(id);
  return { ...node, visual: { ...node.visual, ...visual } };
}

describe("canvas underlay commands", () => {
  it("sets the underlay and switches the canvas to its fixed world size as one undoable step", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const before = editor.exportDocument();

    const result = editor.execute(createSetCanvasUnderlayCommand(a3Landscape));

    expect(result).toEqual({ status: "changed", output: { outOfBoundsNodeIds: [] } });
    const after = editor.getSnapshot();
    expect(after.documentRevision).toBe(1);
    expect(after.document.canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1587, height: 1123 },
      underlay: {
        kind: "pdf",
        src: "asset://floor-1.pdf",
        page: 1,
        pageSize: { width: 1190.55, height: 841.89 },
        width: 1587,
        height: 1123,
        opacity: 1,
        visible: true,
        fileName: "floor-1.pdf",
      },
    });
    const afterExport = editor.exportDocument();

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.getSnapshot().capabilities.canUndo).toBe(false);

    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(afterExport);
  });

  it("replaces the underlay without moving nodes and reports nodes outside the new canvas", () => {
    const document = buildDocument();
    document.nodes = [
      placedNode("inside", { x: 100, y: 100, width: 120, height: 40 }),
      placedNode("partly-outside", { x: 750, y: 100, width: 120, height: 40 }),
      placedNode("rotated-inside", { x: 700, y: 100, width: 120, height: 40, rotation: 90 }),
      placedNode("scaled-outside", { x: 600, y: 900, width: 100, height: 100, scaleX: 3 }),
      placedNode("far-outside", { x: 2000, y: 50, width: 120, height: 40 }),
      placedNode("negative", { x: -10, y: 500, width: 120, height: 40 }),
    ];
    const editor = createHeadlessEditor({ initialDocument: document });
    expect(editor.execute(createSetCanvasUnderlayCommand(a3Landscape))).toEqual({
      status: "changed",
      output: { outOfBoundsNodeIds: ["far-outside", "negative"] },
    });
    const nodesBefore = editor.exportDocument().nodes;
    const afterFirst = editor.exportDocument();

    const replaced = editor.execute(createSetCanvasUnderlayCommand(a4Portrait));

    expect(replaced).toEqual({
      status: "changed",
      output: {
        outOfBoundsNodeIds: ["partly-outside", "scaled-outside", "far-outside", "negative"],
      },
    });
    expect(editor.exportDocument().nodes).toEqual(nodesBefore);
    expect(editor.getSnapshot().document.canvas).toMatchObject({
      fixedSize: { width: 794, height: 1123 },
      underlay: { src: "asset://floor-2.pdf", page: 3, width: 794, height: 1123 },
    });
    expect(editor.getSnapshot().document.canvas.underlay).not.toHaveProperty("fileName");

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(afterFirst);
  });

  it("treats setting the identical underlay again as an exact no-op", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    const before = editor.getSnapshot();

    expect(editor.execute(createSetCanvasUnderlayCommand(a3Landscape))).toEqual({
      status: "no-op",
    });
    expect(editor.getSnapshot()).toBe(before);
  });

  it("restores fixed mode and underlay world size when re-applying the same underlay after canvas resize", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    editor.execute(createSetCanvasSizeModeCommand("fit"));
    editor.execute(createSetCanvasFixedSizeCommand(640, 480));
    const before = editor.exportDocument();

    expect(editor.execute(createSetCanvasUnderlayCommand(a3Landscape))).toEqual({
      status: "changed",
      output: { outOfBoundsNodeIds: [] },
    });
    expect(editor.getSnapshot().document.canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1587, height: 1123 },
    });
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
  });

  it.each([
    ["blank src", { ...a3Landscape, src: " " }, "underlay.src"],
    ["page 0", { ...a3Landscape, page: 0 }, "underlay.page"],
    ["fractional page", { ...a3Landscape, page: 1.5 }, "underlay.page"],
    ["zero page width", { ...a3Landscape, pageSize: { width: 0, height: 10 } }, "pageSize.width"],
    [
      "NaN page height",
      { ...a3Landscape, pageSize: { width: 10, height: Number.NaN } },
      "pageSize.height",
    ],
    [
      "null pageSize",
      (() => {
        const invalid = { ...a3Landscape };
        Reflect.set(invalid, "pageSize", null);
        return invalid;
      })(),
      "underlay.pageSize",
    ],
    [
      "missing pageSize",
      (() => {
        const invalid = { ...a3Landscape };
        Reflect.deleteProperty(invalid, "pageSize");
        return invalid;
      })(),
      "underlay.pageSize",
    ],
    ["opacity above 1", { ...a3Landscape, opacity: 2 }, "underlay.opacity"],
  ])("rejects set input with %s before it reaches the document", (_label, input, path) => {
    expect(() => createSetCanvasUnderlayCommand(input)).toThrow(TypeError);
    expect(() => createSetCanvasUnderlayCommand(input)).toThrow(path);
  });
});

describe("removing the canvas underlay", () => {
  it("removes the underlay as an undoable step and keeps the canvas size", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    const withUnderlay = editor.exportDocument();

    expect(editor.execute(createRemoveCanvasUnderlayCommand())).toEqual({ status: "changed" });
    expect(editor.getSnapshot().documentRevision).toBe(2);
    expect(editor.getSnapshot().document.canvas).not.toHaveProperty("underlay");
    expect(editor.getSnapshot().document.canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1587, height: 1123 },
    });
    const removed = editor.exportDocument();

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(withUnderlay);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(removed);
  });

  it("is a no-op when the canvas has no underlay", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const before = editor.getSnapshot();

    expect(editor.execute(createRemoveCanvasUnderlayCommand())).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
  });
});

describe("updating canvas underlay properties", () => {
  it.each([
    ["opacity", { opacity: 0.35 }, { opacity: 0.35, visible: true }],
    ["visibility", { visible: false }, { opacity: 0.5, visible: false }],
    ["both", { opacity: 0, visible: false }, { opacity: 0, visible: false }],
    ["clamped high opacity", { opacity: 7 }, { opacity: 1, visible: true }],
    ["clamped negative opacity", { opacity: -0.5 }, { opacity: 0, visible: true }],
  ])("changes %s as an undoable step without touching the rest", (_label, patch, expected) => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.execute(createSetCanvasUnderlayCommand({ ...a3Landscape, opacity: 0.5 }));
    const before = editor.exportDocument();

    expect(editor.execute(createUpdateCanvasUnderlayCommand(patch))).toEqual({
      status: "changed",
    });
    const after = editor.exportDocument();
    expect(after.canvas.underlay).toEqual({ ...before.canvas.underlay, ...expected });
    expect({ ...after.canvas, underlay: undefined }).toEqual({
      ...before.canvas,
      underlay: undefined,
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(before);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(after);
  });

  it.each([
    ["no underlay", false, { opacity: 0.2 }],
    ["equal values", true, { opacity: 1, visible: true }],
    ["empty patch", true, {}],
    ["NaN opacity", true, { opacity: Number.NaN }],
  ])("is an exact no-op for %s", (_label, hasUnderlay, patch) => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    if (hasUnderlay) editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    const before = editor.getSnapshot();

    expect(editor.execute(createUpdateCanvasUnderlayCommand(patch))).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
  });
});

describe("existing canvas settings leave the underlay alone", () => {
  it.each([
    [
      "update canvas settings",
      () =>
        createUpdateCanvasSettingsCommand({
          backgroundColor: "#101828",
          fixedSize: { width: 1920, height: 1080 },
          grid: { enabled: false, size: 32 },
          snapping: { enabled: true },
        }),
    ],
    ["set fixed size", () => createSetCanvasFixedSizeCommand(640, 480)],
    ["set size mode", () => createSetCanvasSizeModeCommand("fit")],
    ["set grid size", () => createSetGridSizeCommand(48)],
  ])("%s keeps the underlay unchanged and unstretched", (_label, createCommand) => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    const underlay = editor.exportDocument().canvas.underlay;

    expect(editor.execute(createCommand())).toEqual({ status: "changed" });
    expect(editor.exportDocument().canvas.underlay).toEqual(underlay);

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.exportDocument().canvas.underlay).toEqual(underlay);
  });
});

describe("document operations and the underlay", () => {
  function editorWithUnderlayAndNode() {
    const document = buildDocument();
    document.nodes = [placedNode("pump", { x: 100, y: 100 })];
    const editor = createHeadlessEditor({ initialDocument: document });
    editor.execute(createSetCanvasUnderlayCommand(a3Landscape));
    return editor;
  }

  it("copy and paste neither carry nor drop the underlay", () => {
    const editor = editorWithUnderlayAndNode();
    const underlay = editor.exportDocument().canvas.underlay;
    editor.setSelectedNodeIds(["pump"]);

    expect(editor.copySelectedNodes().status).toBe("copied");
    expect(JSON.stringify(editor.getSnapshot().session.clipboard)).not.toContain("underlay");
    expect(editor.pasteClipboard().status).toBe("changed");

    expect(editor.exportDocument().nodes).toHaveLength(2);
    expect(editor.exportDocument().canvas.underlay).toEqual(underlay);
  });

  it("deleting every node keeps the underlay", () => {
    const editor = editorWithUnderlayAndNode();
    const underlay = editor.exportDocument().canvas.underlay;

    expect(editor.execute(createDeleteNodesCommand({ targetIds: ["pump"] })).status).toBe(
      "changed",
    );
    expect(editor.exportDocument().nodes).toEqual([]);
    expect(editor.exportDocument().canvas.underlay).toEqual(underlay);
  });

  it("replacing the document adopts the replacement's underlay and undo restores the old one", () => {
    const editor = editorWithUnderlayAndNode();
    const original = editor.exportDocument();

    expect(editor.execute(createReplaceDocumentCommand(buildDocument())).status).toBe("changed");
    expect(editor.exportDocument().canvas).not.toHaveProperty("underlay");

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.exportDocument()).toEqual(original);

    const replacement = { ...buildDocument(), canvas: original.canvas };
    const fresh = createHeadlessEditor({ initialDocument: buildDocument() });
    expect(fresh.execute(createReplaceDocumentCommand(replacement)).status).toBe("changed");
    expect(fresh.exportDocument().canvas.underlay).toEqual(original.canvas.underlay);
  });

  it("keeps the underlay as plain JSON in snapshots and exports", () => {
    const editor = editorWithUnderlayAndNode();
    const exported = editor.exportDocument();

    expect(JSON.parse(JSON.stringify(exported))).toEqual(exported);
    expect(Object.isFrozen(editor.getSnapshot().document.canvas.underlay)).toBe(true);
  });
});
