export {
  createHeadlessState,
  createDefaultCanvasConfig,
  createDefaultClipboardState,
  createDefaultSnappingConfig,
} from "./state";
export type { CreateHeadlessStateOptions, HeadlessClipboardState, HeadlessState } from "./state";

export {
  applyHeadlessDocument,
  cloneCanvasConfig,
  cloneNodeInstance,
  exportHeadlessDocument,
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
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
  addPipeFromWorldPoints,
  normalizePipeWorldPoints,
  patchPipeFromWorldPoints,
} from "./pipes";

export {
  copySelectedNodes,
  deleteSelectedNodes,
  pasteClipboard,
  PASTE_OFFSET_STEP,
} from "./clipboard";

export {
  dispatchHeadlessHotkey,
  executeHeadlessHotkeyAction,
  hasWindowTextSelection,
  resolveHeadlessHotkey,
  resolveHotkeyCapabilitiesFromState,
  createWindowHotkeysController,
} from "./hotkeys";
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
