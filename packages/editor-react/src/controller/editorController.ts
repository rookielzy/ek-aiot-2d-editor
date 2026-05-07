import {
  EditorMode,
  type AlignKind,
  type BindingValues,
  type CanvasSizeMode,
  type DataBindingItem,
  type DistributeKind,
  type EditorDocument,
  type EditorTool,
  type HeadlessCapabilities,
  type HeadlessHotkeyAction,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
  type MaterialItem,
  type MatchSizeKind,
  type NodeInstance,
  type PipeGeometryData,
  type PipePoint,
  type RuntimeHttpDataset,
  type RuntimeVisualRule,
  addNodeDataBinding,
  addNodeFromMaterial,
  addNodeVisualRule,
  addPipeFromWorldPoints,
  addRuntimeHttpDataset,
  alignSelectedNodes,
  applyHeadlessDocument,
  applyLayerPatches,
  applyLayerReorder,
  applyLayerStepMove,
  bringSelectedForward,
  bringSelectedToFront,
  checkpointHistory,
  clearHistory,
  clearSelection,
  copySelectedNodes,
  createHeadlessState,
  deleteSelectedNodes,
  distributeSelectedNodes,
  duplicateRuntimeHttpDataset,
  executeHeadlessHotkeyAction,
  exportHeadlessDocument,
  matchSelectedSizes,
  nudgeSelectedNodes,
  pasteClipboard,
  patchNodeDataBinding,
  patchNodeDeviceInfo,
  patchNodeText,
  patchNodeVisualRule,
  patchNodesVisual,
  patchPipeFromWorldPoints,
  patchPipeGeometryStyle,
  patchRuntimeHttpDataset,
  redoHistory,
  removeNodeDataBinding,
  removeNodeVisualRule,
  removeRuntimeHttpDataset,
  reorderRuntimeHttpDataset,
  selectHeadlessCapabilities,
  sendSelectedBackward,
  sendSelectedToBack,
  setRuntimeHttpDatasetEnabled,
  setActiveTool,
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setMaterials,
  setSelectedNodeIds,
  setSelectedNodesVisible,
  setSnappingEnabled,
  setSnappingThresholdPx,
  undoHistory,
} from "@ek-aiot/2d-editor-core";
import type { CreateHeadlessStateOptions, HeadlessState } from "@ek-aiot/2d-editor-core";

export type EditorControllerListener = () => void;

export const ApplyDocumentHistoryPolicy = {
  CLEAR: "clear",
  CHECKPOINT: "checkpoint",
  PRESERVE: "preserve",
} as const;

export type ApplyDocumentHistoryPolicy =
  (typeof ApplyDocumentHistoryPolicy)[keyof typeof ApplyDocumentHistoryPolicy];

export type EditorDocumentChangeMeta = {
  kind: "applyDocument" | "action";
  source: "host" | "user" | "internal";
  action?: string;
  historyPolicy?: ApplyDocumentHistoryPolicy;
};

export type EditorControllerSnapshot = {
  revision: number;
  headlessState: Readonly<HeadlessState>;
  mode: EditorMode;
  bindingValues: BindingValues;
  materials: MaterialItem[];
  capabilities: HeadlessCapabilities;
  selectedNodeIds: string[];
  selectedNodes: NodeInstance[];
  singleSelectedNode: NodeInstance | null;
  singleSelectedMaterial: MaterialItem | null;
};

type HeadlessInitialState = NonNullable<CreateHeadlessStateOptions["initialState"]>;

export type CreateEditorControllerOptions = {
  initialDocument?: EditorDocument;
  initialHeadlessState?: Partial<HeadlessInitialState>;
  initialMode?: EditorMode;
  initialBindingValues?: BindingValues;
  initialMaterials?: MaterialItem[];
  onDocumentChange?: (doc: EditorDocument, meta: EditorDocumentChangeMeta) => void;
};

export type EditorController = {
  subscribe: (listener: EditorControllerListener) => () => void;
  getSnapshot: () => EditorControllerSnapshot;

  exportDocument: () => EditorDocument;
  applyDocument: (
    doc: EditorDocument,
    options?: {
      source?: EditorDocumentChangeMeta["source"];
      historyPolicy?: ApplyDocumentHistoryPolicy;
    },
  ) => void;

  setMode: (mode: EditorMode) => void;
  setBindingValues: (values: BindingValues) => void;
  setMaterials: (materials: MaterialItem[]) => void;

  actions: {
    // selection/tool
    setSelectedNodeIds: (ids: string[]) => void;
    clearSelection: () => void;
    setActiveTool: (tool: EditorTool) => void;

    // canvas/snapping
    setCanvasSizeMode: (mode: CanvasSizeMode) => void;
    setCanvasFixedSize: (width: number, height: number) => void;
    setCanvasBackgroundColor: (color: string) => void;
    setGridEnabled: (enabled: boolean) => void;
    setGridSize: (size: number) => void;
    setGridColor: (color: string) => void;
    setGridOpacity: (opacity: number) => void;
    setGridStrokeWidth: (strokeWidth: number) => void;
    setSnappingEnabled: (enabled: boolean) => void;
    setSnappingThresholdPx: (thresholdPx: number) => void;

    // node ops
    addNodeFromMaterial: (params: {
      materialType: string;
      dropWorld: { x: number; y: number };
      textMultiFallback?: string;
      fallbackTextMultiFallback?: string;
    }) => string | null;
    patchNodeDeviceInfo: (params: { id: string; deviceId: string; deviceName: string }) => void;

    // bindings
    addNodeDataBinding: (params: {
      nodeId: string;
      propertyName?: string;
      fallbackPropertyName?: string;
    }) => string | null;
    patchNodeDataBinding: (params: { nodeId: string; binding: DataBindingItem }) => void;
    removeNodeDataBinding: (params: { nodeId: string; bindingId: string }) => void;

    // runtime style rules
    addNodeVisualRule: (params: {
      nodeId: string;
      target: RuntimeVisualRule["target"];
    }) => string | null;
    patchNodeVisualRule: (params: { nodeId: string; rule: RuntimeVisualRule }) => void;
    removeNodeVisualRule: (params: { nodeId: string; ruleId: string }) => void;

    // runtime datasets
    addRuntimeHttpDataset: (params?: { name?: string; fallbackName?: string }) => string;
    patchRuntimeHttpDataset: (params: { dataset: RuntimeHttpDataset }) => void;
    duplicateRuntimeHttpDataset: (params: {
      datasetId: string;
      nameSuffix?: string;
    }) => string | null;
    removeRuntimeHttpDataset: (params: { datasetId: string }) => void;
    setRuntimeHttpDatasetEnabled: (params: { datasetId: string; enabled: boolean }) => void;
    reorderRuntimeHttpDataset: (params: { datasetId: string; toIndex: number }) => void;

    // geometry
    alignSelectedNodes: (params: { kind: AlignKind }) => void;
    distributeSelectedNodes: (params: { kind: DistributeKind }) => void;
    matchSelectedSizes: (params: { kind: MatchSizeKind }) => void;

    // layers
    applyLayerPatches: (patches: LayerPatch[]) => void;
    applyLayerReorder: (kind: LayerReorderKind) => void;
    applyLayerStepMove: (kind: LayerStepMoveKind) => void;
    bringSelectedToFront: () => void;
    sendSelectedToBack: () => void;
    bringSelectedForward: () => void;
    sendSelectedBackward: () => void;

    // pipes
    addPipeFromWorldPoints: (params: {
      points: PipePoint[];
      name?: string;
      fallbackName?: string;
    }) => string | null;
    patchPipeFromWorldPoints: (params: { id: string; pointsWorld: PipePoint[] }) => void;
    patchPipeGeometryStyle: (params: {
      id: string;
      patch: Partial<
        Pick<
          PipeGeometryData,
          | "dashed"
          | "cornerRadius"
          | "arrowStart"
          | "arrowEnd"
          | "flowEnabled"
          | "flowBindingKey"
          | "flowActiveValues"
          | "flowReverseValues"
          | "flowSpeedMode"
          | "flowSpeed"
          | "flowSpeedBindingKey"
        >
      >;
    }) => void;

    // clipboard/history
    copySelectedNodes: () => void;
    pasteClipboard: () => string[];
    deleteSelectedNodes: () => void;
    checkpointHistory: () => void;
    clearHistory: () => void;
    undo: () => void;
    redo: () => void;

    // hotkeys
    executeHotkeyAction: (action: HeadlessHotkeyAction) => void;

    // visual/text
    patchNodesVisual: (
      patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
    ) => void;
    patchNodeText: (params: { id: string; text: string }) => void;
    setSelectedNodesVisible: (visible: boolean) => void;
    nudgeSelectedNodes: (params: { dx: number; dy: number }) => void;
  };
};

function normalizeMode(mode: EditorMode | undefined): EditorMode {
  if (mode === EditorMode.EDIT || mode === EditorMode.PREVIEW || mode === EditorMode.DISPLAY) {
    return mode;
  }
  return EditorMode.EDIT;
}

function cloneBindingValues(values: BindingValues | undefined): BindingValues {
  if (!values) return {};
  return { ...values };
}

function resolveHotkeyDocumentEffect(action: HeadlessHotkeyAction): boolean {
  switch (action.kind) {
    case "copy-selected":
      return false;
    case "paste-clipboard":
      return true;
    case "delete-selected":
      return true;
    case "undo":
      return true;
    case "redo":
      return true;
    case "set-selected-visible":
      return true;
    case "nudge":
      return true;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function createEditorController(
  options: CreateEditorControllerOptions = {},
): EditorController {
  const resolvedMode = normalizeMode(options.initialMode);
  const resolvedBindingValues = cloneBindingValues(options.initialBindingValues);

  const initialState: Partial<HeadlessInitialState> = { ...options.initialHeadlessState };
  if (options.initialMaterials !== undefined) {
    initialState.materials = options.initialMaterials;
  }

  const headlessState = createHeadlessState({
    initialDocument: options.initialDocument,
    initialState,
  });

  let mode = resolvedMode;
  let bindingValues = resolvedBindingValues;
  const listeners = new Set<EditorControllerListener>();
  const onDocumentChange = options.onDocumentChange;

  let revision = 0;
  let cachedSnapshot: EditorControllerSnapshot | null = null;
  let cachedRevision = -1;

  function buildSnapshot(): EditorControllerSnapshot {
    const nodeById = new Map<string, NodeInstance>();
    for (const node of headlessState.nodes) nodeById.set(node.id, node);

    const selectedNodes: NodeInstance[] = [];
    for (const id of headlessState.selectedNodeIds) {
      const node = nodeById.get(id);
      if (node) selectedNodes.push(node);
    }
    const singleSelectedNode = selectedNodes.length === 1 ? (selectedNodes[0] ?? null) : null;

    const materials = headlessState.materials;
    const singleSelectedMaterial =
      singleSelectedNode && materials.length > 0
        ? (materials.find((item) => item.type === singleSelectedNode.type) ?? null)
        : null;

    return {
      revision,
      headlessState,
      mode,
      bindingValues,
      materials,
      capabilities: selectHeadlessCapabilities(headlessState),
      selectedNodeIds: [...headlessState.selectedNodeIds],
      selectedNodes,
      singleSelectedNode,
      singleSelectedMaterial,
    };
  }

  function getSnapshot(): EditorControllerSnapshot {
    if (cachedSnapshot && cachedRevision === revision) return cachedSnapshot;
    cachedSnapshot = buildSnapshot();
    cachedRevision = revision;
    return cachedSnapshot;
  }

  function notifySubscribers(): void {
    revision += 1;
    cachedSnapshot = null;
    cachedRevision = -1;

    const callbacks = [...listeners];
    for (const callback of callbacks) {
      callback();
    }
  }

  function emitDocumentChange(meta: EditorDocumentChangeMeta): void {
    if (!onDocumentChange) return;
    onDocumentChange(exportHeadlessDocument(headlessState), meta);
  }

  function runWriteIntent<T>(
    mutator: () => T,
    params: { affectsDocument: boolean; meta: EditorDocumentChangeMeta },
  ): T {
    const result = mutator();

    if (params.affectsDocument) {
      emitDocumentChange(params.meta);
    }

    notifySubscribers();
    return result;
  }

  function subscribe(listener: EditorControllerListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function exportDocument(): EditorDocument {
    return exportHeadlessDocument(headlessState);
  }

  function applyDocument(
    doc: EditorDocument,
    options: {
      source?: EditorDocumentChangeMeta["source"];
      historyPolicy?: ApplyDocumentHistoryPolicy;
    } = {},
  ): void {
    const source = options.source ?? "host";
    const historyPolicy = options.historyPolicy ?? ApplyDocumentHistoryPolicy.CLEAR;

    runWriteIntent(
      () => {
        if (historyPolicy === ApplyDocumentHistoryPolicy.CLEAR) {
          clearHistory(headlessState);
        } else if (historyPolicy === ApplyDocumentHistoryPolicy.CHECKPOINT) {
          checkpointHistory(headlessState);
        }

        applyHeadlessDocument(headlessState, doc);
      },
      {
        affectsDocument: true,
        meta: { kind: "applyDocument", source, historyPolicy },
      },
    );
  }

  function setMode(nextMode: EditorMode): void {
    const normalized = normalizeMode(nextMode);
    if (normalized === mode) return;
    mode = normalized;
    notifySubscribers();
  }

  function setBindingValues(nextValues: BindingValues): void {
    if (nextValues === bindingValues) return;
    bindingValues = cloneBindingValues(nextValues);
    notifySubscribers();
  }

  function setControllerMaterials(nextMaterials: MaterialItem[]): void {
    runWriteIntent(
      () => {
        setMaterials(headlessState, nextMaterials);
      },
      {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "setMaterials" },
      },
    );
  }

  const actions: EditorController["actions"] = {
    setSelectedNodeIds: (ids) =>
      runWriteIntent(() => setSelectedNodeIds(headlessState, ids), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "setSelectedNodeIds" },
      }),
    clearSelection: () =>
      runWriteIntent(() => clearSelection(headlessState), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "clearSelection" },
      }),
    setActiveTool: (tool) =>
      runWriteIntent(() => setActiveTool(headlessState, tool), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "setActiveTool" },
      }),

    setCanvasSizeMode: (mode) =>
      runWriteIntent(() => setCanvasSizeMode(headlessState, mode), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setCanvasSizeMode" },
      }),
    setCanvasFixedSize: (width, height) =>
      runWriteIntent(() => setCanvasFixedSize(headlessState, width, height), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setCanvasFixedSize" },
      }),
    setCanvasBackgroundColor: (color) =>
      runWriteIntent(() => setCanvasBackgroundColor(headlessState, color), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setCanvasBackgroundColor" },
      }),
    setGridEnabled: (enabled) =>
      runWriteIntent(() => setGridEnabled(headlessState, enabled), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setGridEnabled" },
      }),
    setGridSize: (size) =>
      runWriteIntent(() => setGridSize(headlessState, size), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setGridSize" },
      }),
    setGridColor: (color) =>
      runWriteIntent(() => setGridColor(headlessState, color), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setGridColor" },
      }),
    setGridOpacity: (opacity) =>
      runWriteIntent(() => setGridOpacity(headlessState, opacity), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setGridOpacity" },
      }),
    setGridStrokeWidth: (strokeWidth) =>
      runWriteIntent(() => setGridStrokeWidth(headlessState, strokeWidth), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setGridStrokeWidth" },
      }),
    setSnappingEnabled: (enabled) =>
      runWriteIntent(() => setSnappingEnabled(headlessState, enabled), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "setSnappingEnabled" },
      }),
    setSnappingThresholdPx: (thresholdPx) =>
      runWriteIntent(() => setSnappingThresholdPx(headlessState, thresholdPx), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "setSnappingThresholdPx" },
      }),

    addNodeFromMaterial: (params) =>
      runWriteIntent(() => addNodeFromMaterial(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "addNodeFromMaterial" },
      }),
    patchNodeDeviceInfo: (params) =>
      runWriteIntent(() => patchNodeDeviceInfo(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchNodeDeviceInfo" },
      }),

    addNodeDataBinding: (params) =>
      runWriteIntent(() => addNodeDataBinding(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "addNodeDataBinding" },
      }),
    patchNodeDataBinding: (params) =>
      runWriteIntent(() => patchNodeDataBinding(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchNodeDataBinding" },
      }),
    removeNodeDataBinding: (params) =>
      runWriteIntent(() => removeNodeDataBinding(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "removeNodeDataBinding" },
      }),

    addNodeVisualRule: (params) =>
      runWriteIntent(() => addNodeVisualRule(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "addNodeVisualRule" },
      }),
    patchNodeVisualRule: (params) =>
      runWriteIntent(() => patchNodeVisualRule(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchNodeVisualRule" },
      }),
    removeNodeVisualRule: (params) =>
      runWriteIntent(() => removeNodeVisualRule(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "removeNodeVisualRule" },
      }),

    addRuntimeHttpDataset: (params) =>
      runWriteIntent(() => addRuntimeHttpDataset(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "addRuntimeHttpDataset" },
      }),
    patchRuntimeHttpDataset: (params) =>
      runWriteIntent(() => patchRuntimeHttpDataset(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchRuntimeHttpDataset" },
      }),
    duplicateRuntimeHttpDataset: (params) =>
      runWriteIntent(() => duplicateRuntimeHttpDataset(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "duplicateRuntimeHttpDataset" },
      }),
    removeRuntimeHttpDataset: (params) =>
      runWriteIntent(() => removeRuntimeHttpDataset(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "removeRuntimeHttpDataset" },
      }),
    setRuntimeHttpDatasetEnabled: (params) =>
      runWriteIntent(() => setRuntimeHttpDatasetEnabled(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setRuntimeHttpDatasetEnabled" },
      }),
    reorderRuntimeHttpDataset: (params) =>
      runWriteIntent(() => reorderRuntimeHttpDataset(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "reorderRuntimeHttpDataset" },
      }),

    alignSelectedNodes: (params) =>
      runWriteIntent(() => alignSelectedNodes(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "alignSelectedNodes" },
      }),
    distributeSelectedNodes: (params) =>
      runWriteIntent(() => distributeSelectedNodes(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "distributeSelectedNodes" },
      }),
    matchSelectedSizes: (params) =>
      runWriteIntent(() => matchSelectedSizes(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "matchSelectedSizes" },
      }),

    applyLayerPatches: (patches) =>
      runWriteIntent(() => applyLayerPatches(headlessState, patches), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "applyLayerPatches" },
      }),
    applyLayerReorder: (kind) =>
      runWriteIntent(() => applyLayerReorder(headlessState, kind), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "applyLayerReorder" },
      }),
    applyLayerStepMove: (kind) =>
      runWriteIntent(() => applyLayerStepMove(headlessState, kind), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "applyLayerStepMove" },
      }),
    bringSelectedToFront: () =>
      runWriteIntent(() => bringSelectedToFront(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "bringSelectedToFront" },
      }),
    sendSelectedToBack: () =>
      runWriteIntent(() => sendSelectedToBack(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "sendSelectedToBack" },
      }),
    bringSelectedForward: () =>
      runWriteIntent(() => bringSelectedForward(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "bringSelectedForward" },
      }),
    sendSelectedBackward: () =>
      runWriteIntent(() => sendSelectedBackward(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "sendSelectedBackward" },
      }),

    addPipeFromWorldPoints: (params) =>
      runWriteIntent(() => addPipeFromWorldPoints(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "addPipeFromWorldPoints" },
      }),
    patchPipeFromWorldPoints: (params) =>
      runWriteIntent(() => patchPipeFromWorldPoints(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchPipeFromWorldPoints" },
      }),
    patchPipeGeometryStyle: (params) =>
      runWriteIntent(() => patchPipeGeometryStyle(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchPipeGeometryStyle" },
      }),

    copySelectedNodes: () =>
      runWriteIntent(() => copySelectedNodes(headlessState), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "copySelectedNodes" },
      }),
    pasteClipboard: () =>
      runWriteIntent(() => pasteClipboard(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "pasteClipboard" },
      }),
    deleteSelectedNodes: () =>
      runWriteIntent(() => deleteSelectedNodes(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "deleteSelectedNodes" },
      }),
    checkpointHistory: () =>
      runWriteIntent(() => checkpointHistory(headlessState), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "checkpointHistory" },
      }),
    clearHistory: () =>
      runWriteIntent(() => clearHistory(headlessState), {
        affectsDocument: false,
        meta: { kind: "action", source: "internal", action: "clearHistory" },
      }),
    undo: () =>
      runWriteIntent(() => undoHistory(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "undoHistory" },
      }),
    redo: () =>
      runWriteIntent(() => redoHistory(headlessState), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "redoHistory" },
      }),

    executeHotkeyAction: (action) =>
      runWriteIntent(() => executeHeadlessHotkeyAction(headlessState, action), {
        affectsDocument: resolveHotkeyDocumentEffect(action),
        meta: { kind: "action", source: "internal", action: `hotkey:${action.kind}` },
      }),

    patchNodesVisual: (patches) =>
      runWriteIntent(() => patchNodesVisual(headlessState, patches), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchNodesVisual" },
      }),
    patchNodeText: (params) =>
      runWriteIntent(() => patchNodeText(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "patchNodeText" },
      }),
    setSelectedNodesVisible: (visible) =>
      runWriteIntent(() => setSelectedNodesVisible(headlessState, visible), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "setSelectedNodesVisible" },
      }),
    nudgeSelectedNodes: (params) =>
      runWriteIntent(() => nudgeSelectedNodes(headlessState, params), {
        affectsDocument: true,
        meta: { kind: "action", source: "internal", action: "nudgeSelectedNodes" },
      }),
  };

  return {
    subscribe,
    getSnapshot,
    exportDocument,
    applyDocument,
    setMode,
    setBindingValues,
    setMaterials: setControllerMaterials,
    actions,
  };
}
