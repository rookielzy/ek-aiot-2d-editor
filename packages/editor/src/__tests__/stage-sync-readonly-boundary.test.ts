import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { syncStage } from "../canvas/stageSync";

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
    businessData: { dataBindings: [] },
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
    setSnappingConfig: vi.fn((snapping) => {
      snapping.thresholdPx = 999;
    }),
    setNodes: vi.fn((nodes) => {
      if (mutateNodes) {
        mutateNodes = false;
        nodes[0]!.visual.x = 999;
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
    setBindingValues: vi.fn((values) => {
      values.temperature = 999;
    }),
    setUiTheme: vi.fn((theme) => {
      theme.accent = "#000000";
    }),
    setUiMessages: vi.fn((messages) => {
      messages.materialWarning.title = "mutated";
    }),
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
  it("detaches every mutable Stage input and force targets bypass unchanged revisions", () => {
    const stage = createStage();
    const canvas = createDefaultCanvasConfig();
    const nodes = [createNode()];
    const snapping = { enabled: true, thresholdPx: 8 };
    const bindingValues = { temperature: 12 };
    const materials = [createMaterial()];
    const snapshot = {
      document: {
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: [],
        dataSources: createEmptyDataSources(),
        canvas,
        nodes,
      },
      documentRevision: 3,
      projectionRevision: 4,
      mode: EditorMode.EDIT,
      activeTool: EditorTool.SELECT,
      selectedNodeIds: ["node-1"],
      snapping,
      bindingValues,
      materials,
    };

    const applied = syncStage({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
    });

    expect(applied).not.toBeNull();
    expect(canvas.grid.size).toBe(24);
    expect(nodes[0]?.visual.x).toBe(10);
    expect(snapping.thresholdPx).toBe(8);
    expect(bindingValues.temperature).toBe(12);
    expect(DEFAULT_STAGE_UI_THEME.accent).not.toBe("#000000");
    expect(DEFAULT_STAGE_UI_MESSAGES.materialWarning.title).not.toBe("mutated");

    syncStage({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: applied,
      forceCanvas: true,
      forceNodes: true,
    });

    expect(stage.setCanvasConfig).toHaveBeenCalledTimes(2);
    expect(stage.setNodes).toHaveBeenCalledTimes(2);
    expect(vi.mocked(stage.setCanvasConfig).mock.calls[1]?.[0].grid.size).toBe(24);
    expect(vi.mocked(stage.setNodes).mock.calls[1]?.[0][0]?.visual.x).toBe(10);
  });

  it("uses revisions and source identity for incremental sync, while display is always SELECT with no selection", () => {
    const stage = createStage();
    const canvas = createDefaultCanvasConfig();
    const nodes = [createNode()];
    const snapshot = {
      document: {
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: [],
        dataSources: createEmptyDataSources(),
        canvas,
        nodes,
      },
      documentRevision: 0,
      projectionRevision: 0,
      mode: EditorMode.EDIT,
      activeTool: EditorTool.DRAW_PIPE,
      selectedNodeIds: ["node-1"],
      snapping: { enabled: true, thresholdPx: 8 },
      bindingValues: {},
      materials: [] as MaterialItem[],
    };
    const first = syncStage({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
    });
    vi.mocked(stage.setCanvasConfig).mockClear();
    vi.mocked(stage.setNodes).mockClear();

    syncStage({
      stage,
      snapshot,
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: first,
    });
    expect(stage.setCanvasConfig).not.toHaveBeenCalled();
    expect(stage.setNodes).not.toHaveBeenCalled();

    syncStage({
      stage,
      snapshot: { ...snapshot, mode: EditorMode.DISPLAY, projectionRevision: 1 },
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: first,
    });
    expect(stage.setTool).toHaveBeenLastCalledWith(EditorTool.SELECT);
    expect(stage.setSelection).toHaveBeenLastCalledWith([]);
  });

  it("publishes the detached material snapshot before Stage node synchronization", () => {
    const stage = createStage();
    const order: string[] = [];
    vi.mocked(stage.setNodes).mockImplementation(() => order.push("nodes"));
    const materials = [createMaterial()];

    syncStage({
      stage,
      snapshot: {
        document: {
          schemaVersion: EditorSchemaVersion,
          topologicalConnections: [],
          dataSources: createEmptyDataSources(),
          canvas: createDefaultCanvasConfig(),
          nodes: [createNode()],
        },
        documentRevision: 0,
        projectionRevision: 0,
        mode: EditorMode.EDIT,
        activeTool: EditorTool.SELECT,
        selectedNodeIds: [],
        snapping: { enabled: true, thresholdPx: 8 },
        bindingValues: {},
        materials,
      },
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
      onMaterialSnapshot: (nextMaterials) => {
        order.push("materials");
        expect(nextMaterials).not.toBe(materials);
        expect(nextMaterials[0]).not.toBe(materials[0]);
      },
    });

    expect(order).toEqual(["materials", "nodes"]);
  });

  it("detaches nodeBindingValues and nodeEnumLabels before passing them to Stage", () => {
    const stage = createStage();
    stage.setBindingValues = vi.fn();
    const bindingValues = { "pump-1:temp": 42 };
    const nodeBindingValues = { "node-1": { temp: 42, status: 1 } };
    const nodeEnumLabels = { "node-1": { status: "运行中" } };

    syncStage({
      stage,
      snapshot: {
        document: {
          schemaVersion: EditorSchemaVersion,
          topologicalConnections: [],
          dataSources: createEmptyDataSources(),
          canvas: createDefaultCanvasConfig(),
          nodes: [createNode()],
        },
        documentRevision: 0,
        projectionRevision: 0,
        mode: EditorMode.DISPLAY,
        activeTool: EditorTool.SELECT,
        selectedNodeIds: [],
        snapping: { enabled: true, thresholdPx: 8 },
        bindingValues,
        nodeBindingValues,
        nodeEnumLabels,
        materials: [],
      },
      uiTheme: DEFAULT_STAGE_UI_THEME,
      uiMessages: DEFAULT_STAGE_UI_MESSAGES,
      previousApplied: null,
    });

    const call = vi.mocked(stage.setBindingValues).mock.calls[0];
    expect(call).toBeDefined();
    expect(call?.[0]).toEqual({ "pump-1:temp": 42 });
    expect(call?.[1]).toEqual({ "node-1": { temp: 42, status: 1 } });
    expect(call?.[2]).toEqual({ "node-1": { status: "运行中" } });

    bindingValues["pump-1:temp"] = 999;
    nodeBindingValues["node-1"]!.temp = 999;
    nodeEnumLabels["node-1"]!.status = "故障";

    expect(call?.[0]).toEqual({ "pump-1:temp": 42 });
    expect(call?.[1]).toEqual({ "node-1": { temp: 42, status: 1 } });
    expect(call?.[2]).toEqual({ "node-1": { status: "运行中" } });
  });
});
