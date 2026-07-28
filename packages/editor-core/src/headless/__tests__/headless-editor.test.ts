import { describe, expect, it, vi } from "vitest";

import { createDeleteNodesCommand } from "../../commands/clipboardCommands";
import { issueDocumentCommand } from "../../commands/commandIssuer";
import { createSetGridSizeCommand } from "../../commands/canvasCommands";
import type { DocumentChangeEvent, DocumentCommand } from "../../commands/types";
import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../../types/schema";
import { createHeadlessEditor } from "../editor";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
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
  };
}

function issueSelectionCommand(nodeIds: string[]) {
  return issueDocumentCommand(
    { type: "canvas.select-after-change" },
    { nodeIds },
    (draft, intent) => {
      draft.canvas.grid.size += 1;
      return { selectionHint: { kind: "replace" as const, nodeIds: intent.nodeIds } };
    },
  );
}

function assertSessionOptionsStayNested(): void {
  // @ts-expect-error Session initialization must stay under initialSession.
  createHeadlessEditor({ selectedNodeIds: ["node-a"] });
}
void assertSessionOptionsStayNested;

describe("HeadlessEditor document facade", () => {
  it("constructs canonical frozen defaults and isolates initial sources", () => {
    const source = buildDocument([buildNode("node-a")]);
    const editor = createHeadlessEditor({
      initialDocument: source,
      initialSession: { selectedNodeIds: ["node-a", "missing", "node-a"] },
    });
    const snapshot = editor.getSnapshot();

    expect(snapshot).toMatchObject({
      revision: 0,
      documentRevision: 0,
      session: { selectedNodeIds: ["node-a"] },
      capabilities: { canUndo: false, canRedo: false, selectedCount: 1 },
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.document.nodes[0]?.visual)).toBe(true);
    expect(Object.isFrozen(snapshot.session)).toBe(true);
    expect(Object.isFrozen(snapshot.capabilities)).toBe(true);
    expect(editor.getSnapshot()).toBe(snapshot);

    source.nodes[0]!.name = "mutated";
    expect(editor.getSnapshot().document.nodes[0]?.name).toBe("Node node-a");

    const defaults = createHeadlessEditor().getSnapshot();
    expect(defaults).toMatchObject({
      revision: 0,
      documentRevision: 0,
      document: { schemaVersion: EditorSchemaVersion, nodes: [] },
      session: { selectedNodeIds: [], clipboard: { nodes: [], pasteCount: 0 } },
    });

    const invalid = buildDocument();
    invalid.canvas = undefined as never;
    expect(() => createHeadlessEditor({ initialDocument: invalid })).toThrow(TypeError);
    expect(() =>
      createHeadlessEditor({ initialDocument: null as unknown as EditorDocument }),
    ).toThrow(TypeError);
  });

  it("publishes a changed command only after applying its filtered selection hint", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a"), buildNode("node-b")]),
      initialSession: { selectedNodeIds: ["node-a"] },
    });
    const order: string[] = [];
    const eventSnapshots: ReturnType<typeof editor.getSnapshot>[] = [];
    editor.subscribeDocumentChanges((event) => {
      order.push(`document:${event.revision}`);
      eventSnapshots.push(editor.getSnapshot());
    });
    editor.subscribe(() => order.push(`view:${editor.getSnapshot().revision}`));

    expect(editor.execute(issueSelectionCommand(["node-b", "missing"]))).toEqual({
      status: "changed",
      selectionHint: { kind: "replace", nodeIds: ["node-b", "missing"] },
    });

    const snapshot = editor.getSnapshot();
    expect(snapshot).toMatchObject({
      revision: 1,
      documentRevision: 1,
      session: { selectedNodeIds: ["node-b"] },
      capabilities: { canUndo: true, canRedo: false, selectedCount: 1 },
    });
    expect(eventSnapshots).toEqual([snapshot]);
    expect(order).toEqual(["document:1", "view:1"]);
  });

  it("exposes task transactions while keeping selection changes available", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a"), buildNode("node-b")]),
      initialSession: { selectedNodeIds: ["node-a"] },
    });
    const initialDocument = editor.getSnapshot().document;
    const started = editor.beginTask({ taskId: "headless-task" });
    if (started.status !== "started") throw new Error("Expected task to start");

    expect(editor.executeInTask(started.task, issueSelectionCommand(["node-b"]))).toEqual({
      status: "changed",
      selectionHint: { kind: "replace", nodeIds: ["node-b"] },
    });
    expect(editor.getSnapshot()).toMatchObject({
      revision: 1,
      documentRevision: 1,
      session: { selectedNodeIds: ["node-b"] },
      capabilities: { canUndo: false, canRedo: false },
    });

    expect(editor.setSelectedNodeIds(["node-a"])).toBe(true);
    expect(editor.getSnapshot()).toMatchObject({
      revision: 2,
      session: { selectedNodeIds: ["node-a"] },
    });

    expect(editor.commitTask(started.task)).toEqual({
      status: "committed",
      commandCount: 1,
      documentChanged: true,
    });
    expect(editor.getSnapshot()).toMatchObject({
      revision: 3,
      documentRevision: 1,
      capabilities: { canUndo: true, canRedo: false },
    });

    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document).toBe(initialDocument);
  });

  it("publishes a task rollback after reconciling session state", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a"), buildNode("node-b")]),
      initialSession: { selectedNodeIds: ["node-a"] },
    });
    const initialDocument = editor.getSnapshot().document;
    const events: DocumentChangeEvent[] = [];
    editor.subscribeDocumentChanges((event) => events.push(event));
    const started = editor.beginTask({ taskId: "headless-rollback" });
    if (started.status !== "started") throw new Error("Expected task to start");

    expect(
      editor.executeInTask(started.task, createDeleteNodesCommand({ targetIds: ["node-a"] })),
    ).toEqual({ status: "changed" });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
    expect(editor.rollbackTask(started.task, "cancelled")).toMatchObject({
      status: "rolled-back",
      documentChanged: true,
    });

    expect(editor.getSnapshot()).toMatchObject({
      revision: 2,
      documentRevision: 0,
      session: { selectedNodeIds: [] },
      capabilities: { canUndo: false, canRedo: false },
    });
    expect(editor.getSnapshot().document).toBe(initialDocument);
    expect(events.map((event) => event.kind)).toEqual(["command", "task"]);
  });

  it("reconciles selection after a failed task command triggers automatic rollback", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const initialDocument = editor.getSnapshot().document;
    const started = editor.beginTask({ taskId: "headless-auto-rollback" });
    if (started.status !== "started") throw new Error("Expected task to start");
    const createTemporaryNode = issueDocumentCommand(
      { type: "node.create-temporary" },
      {},
      (draft) => {
        draft.nodes.push(buildNode("temporary"));
        return { selectionHint: { kind: "replace" as const, nodeIds: ["temporary"] } };
      },
    );

    expect(editor.executeInTask(started.task, createTemporaryNode)).toMatchObject({
      status: "changed",
    });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual(["temporary"]);
    const failed = issueDocumentCommand({ type: "canvas.fail" }, {}, () => {
      throw new Error("expected failure");
    });
    expect(editor.executeInTask(started.task, failed)).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });

    expect(editor.getSnapshot().document).toBe(initialDocument);
    expect(editor.getSnapshot().documentRevision).toBe(0);
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
  });

  it("reconciles selection for changed commands without a hint", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("node-a"), buildNode("node-b")]),
      initialSession: { selectedNodeIds: ["node-a", "node-b"] },
    });

    expect(editor.execute(createDeleteNodesCommand({ targetIds: ["node-a"] }))).toEqual({
      status: "changed",
    });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual(["node-b"]);
    expect(editor.getSnapshot().revision).toBe(1);
  });

  it("preserves exact snapshot identity for failed and no-op commands", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const listener = vi.fn();
    const eventListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(eventListener);
    const before = editor.getSnapshot();

    expect(editor.execute(createSetGridSizeCommand(24))).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.undo()).toEqual({ status: "no-op" });
    expect(editor.redo()).toEqual({ status: "no-op" });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.execute({ type: "forged" } as unknown as DocumentCommand)).toMatchObject({
      status: "failed",
      reason: "invalid-command",
    });
    expect(editor.getSnapshot()).toBe(before);

    const throwing = issueDocumentCommand({ type: "canvas.throw" }, {}, (draft) => {
      draft.canvas.grid.size = 99;
      throw new Error("executor failed");
    });
    expect(editor.execute(throwing)).toMatchObject({
      status: "failed",
      reason: "execution-error",
    });
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().session).toBe(before.session);
    expect(listener).not.toHaveBeenCalled();
    expect(eventListener).not.toHaveBeenCalled();
  });

  it("reconciles selection across undo and redo without restoring stale IDs", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const addSelectedNode = issueDocumentCommand({ type: "node.add-selected" }, {}, (draft) => {
      draft.nodes.push(buildNode("node-a"));
      return { selectionHint: { kind: "replace" as const, nodeIds: ["node-a"] } };
    });

    expect(editor.execute(addSelectedNode).status).toBe("changed");
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual(["node-a"]);
    expect(editor.undo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
    expect(editor.redo()).toEqual({ status: "changed" });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
    expect(editor.getSnapshot()).toMatchObject({ revision: 3, documentRevision: 3 });
  });

  it("distinguishes changed reset, history-clearing equal reset, and empty equal reset", () => {
    const editor = createHeadlessEditor({
      initialDocument: buildDocument([buildNode("original")]),
      initialSession: { selectedNodeIds: ["original"] },
    });
    const listener = vi.fn();
    const eventListener = vi.fn();
    editor.subscribe(listener);
    editor.subscribeDocumentChanges(eventListener);

    expect(editor.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    listener.mockClear();
    eventListener.mockClear();
    const equalWithHistory = editor.getSnapshot();
    expect(
      editor.resetDocument(editor.exportDocument(), {
        lifecycleType: "reset",
        reason: "clear-history",
      }),
    ).toEqual({ status: "applied", documentChanged: false });
    expect(editor.getSnapshot()).not.toBe(equalWithHistory);
    expect(editor.getSnapshot()).toMatchObject({ revision: 2, documentRevision: 1 });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual(["original"]);
    expect(editor.getSnapshot().capabilities.canUndo).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(eventListener).not.toHaveBeenCalled();

    listener.mockClear();
    const emptyEqual = editor.getSnapshot();
    expect(
      editor.resetDocument(editor.exportDocument(), {
        lifecycleType: "reset",
        reason: "already-clear",
      }),
    ).toEqual({ status: "applied", documentChanged: false });
    expect(editor.getSnapshot()).toBe(emptyEqual);
    expect(listener).not.toHaveBeenCalled();

    const replacement = buildDocument([buildNode("replacement")]);
    expect(
      editor.resetDocument(replacement, {
        lifecycleType: "replace",
        reason: "host-load",
      }),
    ).toEqual({ status: "applied", documentChanged: true });
    expect(editor.getSnapshot()).toMatchObject({ revision: 3, documentRevision: 2 });
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([]);
    expect(eventListener).toHaveBeenCalledTimes(1);
  });

  it("isolates throwing listeners and rejects listener reentry across both channels", () => {
    const diagnostics = vi.fn();
    const editor = createHeadlessEditor({
      initialDocument: buildDocument(),
      onListenerError: diagnostics,
    });
    const reentrantResults: unknown[] = [];
    editor.subscribeDocumentChanges(() => {
      reentrantResults.push(editor.execute(createSetGridSizeCommand(80)));
      reentrantResults.push(
        editor.resetDocument(buildDocument(), { lifecycleType: "reset", reason: "nested" }),
      );
      throw new Error("document listener failed");
    });
    editor.subscribe(() => {
      reentrantResults.push(editor.undo(), editor.redo());
      throw new Error("view listener failed");
    });

    expect(editor.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    expect(editor.getSnapshot().document.canvas.grid.size).toBe(30);
    expect(reentrantResults).toHaveLength(4);
    for (const result of reentrantResults) {
      expect(result).toMatchObject({ status: "failed", reason: "reentrant" });
    }
    expect(diagnostics).toHaveBeenCalledTimes(2);
  });

  it("snapshots both listener channels before dispatching a transaction", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const existingViewListener = vi.fn();
    const lateViewListener = vi.fn();
    editor.subscribe(existingViewListener);
    editor.subscribeDocumentChanges(() => {
      editor.subscribe(lateViewListener);
    });

    expect(editor.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    expect(existingViewListener).toHaveBeenCalledTimes(1);
    expect(lateViewListener).not.toHaveBeenCalled();

    expect(editor.execute(createSetGridSizeCommand(31))).toEqual({ status: "changed" });
    expect(existingViewListener).toHaveBeenCalledTimes(2);
    expect(lateViewListener).toHaveBeenCalledTimes(1);
  });
});
