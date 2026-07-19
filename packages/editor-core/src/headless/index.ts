export {
  createHeadlessState,
  createDefaultCanvasConfig,
  createDefaultClipboardState,
  createDefaultSnappingConfig,
} from "./state";
export type { CreateHeadlessStateOptions, HeadlessClipboardState, HeadlessState } from "./state";

export { setMaterials } from "./materials";
export type { HeadlessMaterialsState } from "./materials";

export {
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setSnappingEnabled,
  setSnappingThresholdPx,
} from "./canvas";

export {
  applyHeadlessDocument,
  cloneCanvasConfig,
  cloneNodeInstance,
  cloneRuntimeHttpDataset,
  cloneRuntimeHttpDatasets,
  exportHeadlessDocument,
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeRuntimeHttpDataset,
  normalizeRuntimeHttpDatasets,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
} from "./document";
export type { HeadlessDocumentReadableState, HeadlessDocumentWritableState } from "./document";

export {
  HISTORY_MAX,
  MERGE_WINDOW_MS,
  captureHistoryCheckpoint,
  checkpointHistory,
  clearHistory,
  createDefaultHistoryState,
  redoHistory,
  resetHistoryMergeMeta,
  undoHistory,
} from "./history";
export type { HeadlessHistoryState, HeadlessHistoryStateContainer } from "./history";

export { clearSelection, setActiveTool, setSelectedNodeIds } from "./selection";
export type { HeadlessSelectionState } from "./selection";

export {
  nudgeSelectedNodes,
  patchNodeText,
  patchNodesVisual,
  setSelectedNodesVisible,
} from "./nodesVisual";

export {
  addNodeFromMaterial,
  createDefaultDataBindingItem,
  createNodeFromMaterial,
  patchNodeDeviceInfo,
} from "./node";

export { addNodeDataBinding, patchNodeDataBinding, removeNodeDataBinding } from "./dataBinding";

export { addNodeVisualRule, patchNodeVisualRule, removeNodeVisualRule } from "./runtimeStyle";

export {
  addRuntimeHttpDataset,
  createDefaultRuntimeHttpDataset,
  duplicateRuntimeHttpDataset,
  patchRuntimeHttpDataset,
  removeRuntimeHttpDataset,
  reorderRuntimeHttpDataset,
  setRuntimeHttpDatasetEnabled,
} from "./runtimeDatasets";

export type { AlignKind, DistributeKind, MatchSizeKind } from "./geometry";
export { alignSelectedNodes, distributeSelectedNodes, matchSelectedSizes } from "./geometry";

export type { LayerPatch, LayerReorderKind, LayerStepMoveKind } from "./layer";
export {
  applyLayerPatches,
  applyLayerReorder,
  applyLayerStepMove,
  bringSelectedForward,
  bringSelectedToFront,
  sendSelectedBackward,
  sendSelectedToBack,
} from "./layer";

export {
  addPipeFromWorldPoints,
  normalizePipeWorldPoints,
  patchPipeFromWorldPoints,
} from "./pipes";

export { patchPipeGeometryStyle } from "./pipeStyle";

export {
  copySelectedNodes,
  deleteSelectedNodes,
  pasteClipboard,
  PASTE_OFFSET_STEP,
} from "./clipboard";

export {
  dispatchHeadlessHotkey,
  hasWindowTextSelection,
  resolveHeadlessHotkey,
  createWindowHotkeysController,
} from "./hotkeys";
export { executeHeadlessHotkeyAction, resolveHotkeyCapabilitiesFromState } from "./hotkeysLegacy";
export type {
  CreateWindowHotkeysControllerOptions,
  DispatchHeadlessHotkeyOptions,
  DispatchHeadlessHotkeyResult,
  HeadlessHotkeyAction,
  HeadlessHotkeyCapabilities,
  HeadlessHotkeyEvent,
  ResolveHeadlessHotkeyOptions,
  ResolvedHeadlessHotkey,
  WindowHotkeysController,
} from "./hotkeys";

export {
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
  selectSelectionCount,
} from "./selectors";
export type { HeadlessCapabilities } from "./selectors";
