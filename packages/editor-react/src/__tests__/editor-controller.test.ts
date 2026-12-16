import {
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createEmptyDataSources,
  createSetGridSizeCommand,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { afterEach, describe, expect, it, vi } from "vitest";

const createHeadlessEditorCall = vi.hoisted(() => vi.fn());

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createHeadlessEditor: (...args: Parameters<typeof actual.createHeadlessEditor>) => {
      createHeadlessEditorCall(...args);
      return actual.createHeadlessEditor(...args);
    },
  };
});

import { createEditorController } from "../controller/editorController";

function createDoc(params: { backgroundColor?: string; gridSize?: number } = {}): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1280, height: 720 },
      backgroundColor: params.backgroundColor ?? "#ffffff",
      grid: {
        enabled: true,
        size: params.gridSize ?? 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: [],
    dataSources: createEmptyDataSources(),
  };
}

function createNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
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
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createMaterial(): MaterialItem {
  return {
    type: "rect",
    name: "Rectangle",
    category: "basic_shape",
    thumbnail: "",
    defaultVisual: { renderType: "rect", width: 120, height: 80 },
  };
}

describe("editor-react editor controller facade", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("每个 controller 只创建一个 facade，并缓存 readonly coherent 初始 snapshot", () => {
    const initialSession = {
      activeTool: EditorTool.DRAW_PIPE,
      selectedNodeIds: ["missing"],
    };
    const controller = createEditorController({
      initialDocument: createDoc(),
      initialSession,
      initialMode: EditorMode.PREVIEW,
      initialBindingValues: { temperature: 12 },
    });

    expect(createHeadlessEditorCall).toHaveBeenCalledTimes(1);
    expect(createHeadlessEditorCall).toHaveBeenCalledWith({
      initialDocument: expect.any(Object),
      initialSession,
    });

    const snapshot = controller.getSnapshot();
    expect(controller.getSnapshot()).toBe(snapshot);
    expect(snapshot).toMatchObject({
      revision: 0,
      documentRevision: 0,
      mode: EditorMode.PREVIEW,
      bindingValues: { temperature: 12 },
      session: {
        activeTool: EditorTool.DRAW_PIPE,
        selectedNodeIds: [],
      },
      capabilities: {
        canUndo: false,
        canRedo: false,
        canPaste: false,
        selectedCount: 0,
      },
      selectedNodeIds: [],
      selectedNodes: [],
      singleSelectedNode: null,
      singleSelectedMaterial: null,
    });
    expect(snapshot.stageProjection).toMatchObject({
      canvas: snapshot.document.canvas,
      nodes: snapshot.document.nodes,
      selectedNodeIds: snapshot.session.selectedNodeIds,
      activeTool: EditorTool.DRAW_PIPE,
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.bindingValues)).toBe(true);
    expect(Object.isFrozen(snapshot.stageProjection)).toBe(true);
  });

  it("分离 document revision 与 view revision，并让 session mutation 由 facade 归一化", () => {
    const controller = createEditorController({ initialDocument: createDoc() });
    const snapshots = [controller.getSnapshot()];
    controller.subscribe(() => snapshots.push(controller.getSnapshot()));

    expect(controller.actions.setActiveTool(EditorTool.DRAW_PIPE)).toBe(true);
    expect(controller.actions.setActiveTool(EditorTool.DRAW_PIPE)).toBe(false);
    expect(controller.actions.setSnappingEnabled(true)).toBe(true);
    expect(controller.setMode(EditorMode.DISPLAY)).toBe(true);
    expect(controller.setMode(EditorMode.DISPLAY)).toBe(false);

    expect(snapshots).toHaveLength(4);
    expect(controller.getSnapshot()).toMatchObject({
      revision: 3,
      documentRevision: 0,
      mode: EditorMode.DISPLAY,
      session: {
        activeTool: EditorTool.DRAW_PIPE,
        snapping: { enabled: true },
      },
    });

    expect(controller.actions.execute(createSetGridSizeCommand(30))).toEqual({
      status: "changed",
    });
    expect(controller.getSnapshot()).toMatchObject({
      revision: 4,
      documentRevision: 1,
      document: { canvas: { grid: { size: 30 } } },
    });
  });

  it("binding values 使用 clone/freeze，并按值相等时保持 snapshot identity", () => {
    const source = { temperature: 12, online: true };
    const controller = createEditorController({ initialBindingValues: source });
    const initial = controller.getSnapshot();
    const listener = vi.fn();
    controller.subscribe(listener);

    source.temperature = 99;
    expect(initial.bindingValues).toEqual({ temperature: 12, online: true });
    expect(controller.setBindingValues({ online: true, temperature: 12 })).toBe(false);
    expect(controller.getSnapshot()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();

    const next = { temperature: 18, online: true };
    expect(controller.setBindingValues(next)).toBe(true);
    next.temperature = 100;
    expect(controller.getSnapshot().bindingValues).toEqual({ temperature: 18, online: true });
    expect(Object.isFrozen(controller.getSnapshot().bindingValues)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("document/session/selected/Stage projections 不能反向修改 facade canonical state", () => {
    const document = createDoc({ gridSize: 24 });
    document.nodes.push(createNode("node-a"));
    const sourceMaterial = createMaterial();
    const controller = createEditorController({
      initialDocument: document,
      initialSession: { selectedNodeIds: ["node-a"], materials: [sourceMaterial] },
    });
    const snapshot = controller.getSnapshot();

    sourceMaterial.defaultVisual.width = 999;
    expect(snapshot.selectedNodeIds).toEqual(["node-a"]);
    expect(snapshot.selectedNodes).toHaveLength(1);
    expect(snapshot.singleSelectedNode).toBe(snapshot.document.nodes[0]);
    expect(snapshot.singleSelectedMaterial?.defaultVisual.width).toBe(120);

    expect(() => {
      (snapshot.document.canvas.grid as { size: number }).size = 99;
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.session.selectedNodeIds as string[]).push("forged");
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.stageProjection.nodes as unknown[]).push({});
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.singleSelectedNode!.visual as { x: number }).x = 99;
    }).toThrow(TypeError);
    expect(() => {
      (snapshot.singleSelectedMaterial!.defaultVisual as { width: number }).width = 999;
    }).toThrow(TypeError);

    expect(controller.exportDocument().canvas.grid.size).toBe(24);
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(0);
    expect(controller.getSnapshot()).toBe(snapshot);
  });
});
