import { copySelectedNodes, deleteSelectedNodes, pasteClipboard } from "./clipboard";
import { redoHistory, undoHistory } from "./history";
import type { HeadlessHotkeyAction, HeadlessHotkeyCapabilities } from "./hotkeys";
import { nudgeSelectedNodes, setSelectedNodesVisible } from "./nodesVisual";
import { selectHeadlessCapabilities } from "./selectors";
import type { HeadlessState } from "./state";

/** @deprecated U5 removes this compatibility adapter with the legacy writable state API. */
export function resolveHotkeyCapabilitiesFromState(
  state: HeadlessState,
): HeadlessHotkeyCapabilities {
  const capabilities = selectHeadlessCapabilities(state);
  return {
    canUndo: capabilities.canUndo,
    canRedo: capabilities.canRedo,
    canPaste: capabilities.canPaste,
    selectedCount: capabilities.selectedCount,
  };
}

/** @deprecated U5 removes this compatibility adapter with the legacy writable state API. */
export function executeHeadlessHotkeyAction(
  state: HeadlessState,
  action: HeadlessHotkeyAction,
): void {
  switch (action.kind) {
    case "copy-selected":
      copySelectedNodes(state);
      return;
    case "paste-clipboard":
      pasteClipboard(state);
      return;
    case "delete-selected":
      deleteSelectedNodes(state);
      return;
    case "undo":
      undoHistory(state);
      return;
    case "redo":
      redoHistory(state);
      return;
    case "set-selected-visible":
      setSelectedNodesVisible(state, action.visible);
      return;
    case "nudge":
      nudgeSelectedNodes(state, { dx: action.dx, dy: action.dy });
      return;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
