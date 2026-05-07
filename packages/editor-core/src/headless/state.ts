import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type CanvasConfig,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type RuntimeHttpDataset,
} from "../types/schema";

import type { HeadlessDocumentWritableState } from "./document";
import {
  applyHeadlessDocument,
  cloneCanvasConfig,
  cloneNodeInstance,
  cloneRuntimeHttpDatasets,
} from "./document";
import { createDefaultHistoryState, type HeadlessHistoryState } from "./history";
import { setMaterials } from "./materials";
import { setSelectedNodeIds } from "./selection";

export interface HeadlessClipboardState {
  nodes: NodeInstance[];
  pasteCount: number;
}

export interface HeadlessState extends HeadlessDocumentWritableState {
  materials: MaterialItem[];
  activeTool: EditorToolValue;
  snapping: SnappingConfig;
  history: HeadlessHistoryState;
  clipboard: HeadlessClipboardState;
}

export interface CreateHeadlessStateOptions {
  initialDocument?: EditorDocument;
  initialState?: Partial<
    Pick<
      HeadlessState,
      | "materials"
      | "canvas"
      | "nodes"
      | "runtimeDatasets"
      | "selectedNodeIds"
      | "activeTool"
      | "snapping"
    >
  >;
}

export function createDefaultCanvasConfig(): CanvasConfig {
  return {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: {
      width: 1920,
      height: 1080,
    },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };
}

export function createDefaultSnappingConfig(): SnappingConfig {
  return {
    enabled: false,
    thresholdPx: 6,
  };
}

export function createDefaultClipboardState(): HeadlessClipboardState {
  return {
    nodes: [],
    pasteCount: 0,
  };
}

function normalizeTool(tool: EditorToolValue | undefined): EditorToolValue {
  if (
    tool === EditorTool.SELECT ||
    tool === EditorTool.DRAW_PIPE ||
    tool === EditorTool.EDIT_PIPE
  ) {
    return tool;
  }

  return EditorTool.SELECT;
}

function normalizeSnappingConfig(snapping: SnappingConfig | undefined): SnappingConfig {
  const defaults = createDefaultSnappingConfig();
  if (!snapping) return defaults;

  const thresholdPx =
    typeof snapping.thresholdPx === "number" && Number.isFinite(snapping.thresholdPx)
      ? Math.max(1, snapping.thresholdPx)
      : defaults.thresholdPx;

  return {
    enabled: typeof snapping.enabled === "boolean" ? snapping.enabled : defaults.enabled,
    thresholdPx,
  };
}

function cloneInitialNodes(nodes: NodeInstance[] | undefined): NodeInstance[] {
  if (!Array.isArray(nodes)) return [];
  return nodes.map((node) => cloneNodeInstance(node));
}

function cloneInitialRuntimeDatasets(
  runtimeDatasets: RuntimeHttpDataset[] | undefined,
): RuntimeHttpDataset[] {
  return cloneRuntimeHttpDatasets(runtimeDatasets);
}

export function createHeadlessState(options: CreateHeadlessStateOptions = {}): HeadlessState {
  const state: HeadlessState = {
    materials: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    runtimeDatasets: [],
    selectedNodeIds: [],
    activeTool: EditorTool.SELECT,
    snapping: createDefaultSnappingConfig(),
    history: createDefaultHistoryState(),
    clipboard: createDefaultClipboardState(),
  };

  if (options.initialState?.materials) {
    setMaterials(state, options.initialState.materials);
  }

  if (options.initialState?.canvas) {
    state.canvas = cloneCanvasConfig(options.initialState.canvas);
  }

  if (options.initialState?.nodes) {
    state.nodes = cloneInitialNodes(options.initialState.nodes);
  }

  if (options.initialState?.runtimeDatasets) {
    state.runtimeDatasets = cloneInitialRuntimeDatasets(options.initialState.runtimeDatasets);
  }

  if (options.initialDocument) {
    applyHeadlessDocument(state, options.initialDocument);
  } else if (
    options.initialState?.nodes ||
    options.initialState?.canvas ||
    options.initialState?.runtimeDatasets
  ) {
    // 通过 apply 统一归一化语义，确保与 document 导入行为一致。
    applyHeadlessDocument(state, {
      schemaVersion: EditorSchemaVersion,
      canvas: state.canvas,
      nodes: state.nodes,
      runtimeDatasets: state.runtimeDatasets,
    });
  }

  if (Array.isArray(options.initialState?.selectedNodeIds)) {
    setSelectedNodeIds(state, options.initialState.selectedNodeIds);
  }

  state.activeTool = normalizeTool(options.initialState?.activeTool);
  state.snapping = normalizeSnappingConfig(options.initialState?.snapping);

  return state;
}
