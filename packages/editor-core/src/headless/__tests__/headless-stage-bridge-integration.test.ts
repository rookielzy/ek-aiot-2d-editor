import { describe, expect, it, vi } from "vitest";

import {
  createAddPipeCommand,
  createMoveNodesCommand,
  createSetNodeTextCommand,
  createUpdatePipeGeometryCommand,
} from "../../commands";
import { EditorTool } from "../../types/interaction";
import { EditorSchemaVersion, type EditorDocument, type NodeInstance } from "../../types/schema";
import { createHeadlessEditor } from "../editor";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "text_single",
    name: "Temperature",
    visual: {
      x: 100,
      y: 100,
      width: 180,
      height: 48,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildDocument(): EditorDocument {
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
    nodes: [buildNode("node-1")],
    dataSources: { connections: {}, bindings: {} },
  };
}

describe("headless stage bridge integration", () => {
  it("routes completed Stage payloads through facade session methods and command factories", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const documentEvents: string[] = [];
    editor.subscribeDocumentChanges((event) => {
      if (event.kind === "command") documentEvents.push(event.commandType);
    });
    const stage = {
      setNodes: vi.fn(),
      setSelection: vi.fn(),
      setTool: vi.fn(),
    };

    const callbacks = {
      onSelectionChange: (ids: readonly string[]) => editor.setSelectedNodeIds(ids),
      onNodesVisualPatch: (patches: Array<{ id: string; patch: { x?: number; y?: number } }>) =>
        editor.execute(createMoveNodesCommand(patches)),
      onNodeTextPatch: (payload: { id: string; text: string }) =>
        editor.execute(createSetNodeTextCommand(payload.id, payload.text)),
      onPipeDrawCommit: (payload: { pointsWorld: Array<{ x: number; y: number }> }) => {
        const result = editor.execute(
          createAddPipeCommand({ points: payload.pointsWorld, fallbackName: "Pipe" }),
        );
        return result.status === "changed" ? (result.output?.pipeId ?? null) : null;
      },
      onPipeEditCommit: (payload: { id: string; pointsWorld: Array<{ x: number; y: number }> }) =>
        editor.execute(createUpdatePipeGeometryCommand(payload)),
      onToolRequest: (nextTool: (typeof EditorTool)[keyof typeof EditorTool]) =>
        editor.setActiveTool(nextTool),
    };

    expect(callbacks.onSelectionChange(["node-1"])).toBe(true);
    expect(callbacks.onNodesVisualPatch([{ id: "node-1", patch: { x: 140, y: 160 } }])).toEqual({
      status: "changed",
    });
    expect(callbacks.onNodeTextPatch({ id: "node-1", text: "Temperature (committed)" })).toEqual({
      status: "changed",
    });

    const createdPipe = callbacks.onPipeDrawCommit({
      pointsWorld: [
        { x: 120, y: 180 },
        { x: 300, y: 180 },
      ],
    });
    if (!createdPipe) throw new Error("missing created pipe");
    expect(editor.getSnapshot().session.selectedNodeIds).toEqual([createdPipe]);
    expect(
      callbacks.onPipeEditCommit({
        id: createdPipe,
        pointsWorld: [
          { x: 120, y: 180 },
          { x: 240, y: 180 },
          { x: 300, y: 220 },
        ],
      }),
    ).toEqual({ status: "changed" });

    const documentRevision = editor.getSnapshot().documentRevision;
    expect(callbacks.onToolRequest(EditorTool.EDIT_PIPE)).toBe(true);
    expect(callbacks.onToolRequest(EditorTool.SELECT)).toBe(true);
    expect(callbacks.onSelectionChange([createdPipe])).toBe(false);
    expect(editor.getSnapshot().documentRevision).toBe(documentRevision);

    const snapshot = editor.getSnapshot();
    stage.setNodes(snapshot.document.nodes);
    stage.setSelection(snapshot.session.selectedNodeIds);
    stage.setTool(snapshot.session.activeTool);

    expect(snapshot.document.nodes.find((item) => item.id === "node-1")).toMatchObject({
      name: "Temperature (committed)",
      visual: { x: 140, y: 160 },
    });
    expect(snapshot.document.nodes.find((item) => item.id === createdPipe)).toMatchObject({
      type: "pipe_path",
      geometryData: { kind: "pipe_path", points: expect.any(Array) },
    });
    expect(documentEvents).toEqual([
      "node.visual.move",
      "node.set-text",
      "pipe.add",
      "pipe.update-geometry",
    ]);
    expect(Object.isFrozen(snapshot.document.nodes)).toBe(true);
    expect(Object.isFrozen(snapshot.session.selectedNodeIds)).toBe(true);
    expect(stage.setNodes).toHaveBeenCalledWith(snapshot.document.nodes);
    expect(stage.setSelection).toHaveBeenCalledWith([createdPipe]);
    expect(stage.setTool).toHaveBeenCalledWith(EditorTool.SELECT);
  });

  it("keeps preview-only Stage payloads outside facade execution", () => {
    const editor = createHeadlessEditor({ initialDocument: buildDocument() });
    const before = editor.getSnapshot();
    const documentListener = vi.fn();
    const viewListener = vi.fn();
    const stagePreview = vi.fn();
    editor.subscribeDocumentChanges(documentListener);
    editor.subscribe(viewListener);

    const onNodesVisualPreview = (
      patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
    ) => stagePreview(patches);
    const previewPayload = [{ id: "node-1", patch: { x: 999, y: 888 } }];
    onNodesVisualPreview(previewPayload);

    expect(stagePreview).toHaveBeenCalledWith(previewPayload);
    expect(editor.getSnapshot()).toBe(before);
    expect(editor.getSnapshot().document.nodes[0]?.visual).toMatchObject({ x: 100, y: 100 });
    expect(documentListener).not.toHaveBeenCalled();
    expect(viewListener).not.toHaveBeenCalled();
  });
});
