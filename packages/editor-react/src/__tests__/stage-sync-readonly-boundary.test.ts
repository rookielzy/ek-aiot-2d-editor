import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorSchemaVersion,
  cloneEditorDocument,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { createEditorController } from "../controller/editorController";
import type { EditorControllerSnapshot } from "../controller/editorController";
import { syncStageFromControllerSnapshot } from "../utils/stageSync";

function createNode(): NodeInstance {
  return {
    id: "node-1",
    type: "rect",
    name: "Rect",
    visual: {
      x: 10,
      y: 20,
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
      strokeWidth: 2,
    },
    businessData: {
      dataBindings: [],
    },
  };
}

function createDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [createNode()],
    dataSources: createEmptyDataSources(),
  };
}

function createMaterial(): MaterialItem {
  return {
    type: "rect",
    name: "Rect",
    category: "basic_shape",
    thumbnail: "",
    defaultVisual: { width: 120, height: 80, renderType: "rect" },
  };
}

function createStage(): StageHandle {
  let mutateCanvas = true;
  let mutateNodes = true;
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn((canvas) => {
      if (mutateCanvas) {
        mutateCanvas = false;
        canvas.grid.size = 999;
      }
    }),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn((nodes) => {
      const node = nodes[0];
      if (node && mutateNodes) {
        mutateNodes = false;
        node.visual.x = 999;
      }
    }),
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setSelectedBinding: vi.fn(),
    setEditBindingOverlays: vi.fn(),
    setMotionPaused: vi.fn(),
    motionEvents: mockMotionEvents(),
    seekSimulation: vi.fn(),
    setMotionSimulation: vi.fn(),
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => null),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    cancelActivePreview: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

describe("stage sync readonly adapter boundary", () => {
  it("detaches mutable Stage inputs and force targets bypass unchanged snapshot identity", () => {
    const controller = createEditorController({
      initialDocument: createDocument(),
      initialSession: {
        materials: [createMaterial()],
        selectedNodeIds: ["node-1"],
      },
    });
    const snapshot = controller.getSnapshot();
    const stage = createStage();
    const materialsRef = { current: [] as MaterialItem[] };

    const applied = syncStageFromControllerSnapshot({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
      materialsRef,
    });

    expect(applied).not.toBeNull();
    expect(vi.mocked(stage.setCanvasConfig).mock.calls[0]?.[0]).not.toBe(snapshot.document.canvas);
    expect(vi.mocked(stage.setNodes).mock.calls[0]?.[0]).not.toBe(snapshot.document.nodes);
    expect(materialsRef.current).not.toBe(snapshot.materials);
    expect(materialsRef.current[0]).not.toBe(snapshot.materials[0]);
    expect(snapshot.document.canvas.grid.size).toBe(24);
    expect(snapshot.document.nodes[0]?.visual.x).toBe(10);

    materialsRef.current[0]!.defaultVisual.width = 999;
    expect(snapshot.materials[0]?.defaultVisual.width).toBe(120);

    syncStageFromControllerSnapshot({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: applied,
      materialsRef,
      forceCanvas: true,
      forceNodes: true,
    });

    expect(stage.setCanvasConfig).toHaveBeenCalledTimes(2);
    expect(stage.setNodes).toHaveBeenCalledTimes(2);
    expect(vi.mocked(stage.setCanvasConfig).mock.calls[1]?.[0].grid.size).toBe(24);
    expect(vi.mocked(stage.setNodes).mock.calls[1]?.[0][0]?.visual.x).toBe(10);
    expect(snapshot.document.canvas.grid.size).toBe(24);
    expect(snapshot.document.nodes[0]?.visual.x).toBe(10);
  });

  it("binding-only view updates do not resync document inputs", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const stage = createStage();
    const materialsRef = { current: [] as MaterialItem[] };
    const first = syncStageFromControllerSnapshot({
      stage,
      snapshot: controller.getSnapshot(),
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
      materialsRef,
    });
    vi.mocked(stage.setCanvasConfig).mockClear();
    vi.mocked(stage.setNodes).mockClear();

    controller.setBindingValues({ temperature: 12 });
    syncStageFromControllerSnapshot({
      stage,
      snapshot: controller.getSnapshot(),
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: first,
      materialsRef,
    });

    expect(stage.setBindingValues).toHaveBeenLastCalledWith({ temperature: 12 });
    expect(stage.setCanvasConfig).not.toHaveBeenCalled();
    expect(stage.setNodes).not.toHaveBeenCalled();
  });

  it("renders a detached Stage projection without changing the canonical document", () => {
    const controller = createEditorController({ initialDocument: createDocument() });
    const canonical = controller.getSnapshot();
    const projectedDocument = cloneEditorDocument(canonical.document);
    projectedDocument.canvas.backgroundColor = "#111111";
    projectedDocument.nodes[0]!.visual.x = 240;
    const projectedSnapshot: EditorControllerSnapshot = Object.freeze({
      ...canonical,
      revision: canonical.revision + 1,
      stageProjection: Object.freeze({
        ...canonical.stageProjection,
        canvas: projectedDocument.canvas,
        nodes: projectedDocument.nodes,
      }),
    });
    const stage = createStage();
    vi.mocked(stage.setCanvasConfig).mockImplementation(() => {});
    vi.mocked(stage.setNodes).mockImplementation(() => {});
    const materialsRef = { current: [] as MaterialItem[] };

    syncStageFromControllerSnapshot({
      stage,
      snapshot: projectedSnapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
      materialsRef,
    });

    expect(stage.setCanvasConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ backgroundColor: "#111111" }),
    );
    expect(stage.setNodes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: "node-1", visual: expect.objectContaining({ x: 240 }) }),
    ]);
    expect(controller.exportDocument().canvas.backgroundColor).not.toBe("#111111");
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(10);
  });
});
