import { onBeforeUnmount, onMounted } from "vue";
import { resolveHeadlessHotkey, type HeadlessHotkeyAction } from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../../stores/editor.store";
import { isEditableTarget } from "../../utils/dom";

function hasTextSelection(): boolean {
  const selection = window.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

function applyResolvedHotkeyAction(store: EditorStore, action: HeadlessHotkeyAction): void {
  switch (action.kind) {
    case "copy-selected":
      store.copySelectedNodes();
      return;
    case "paste-clipboard":
      store.pasteClipboard();
      return;
    case "delete-selected":
      store.deleteSelectedNodes();
      return;
    case "undo":
      store.undo();
      return;
    case "redo":
      store.redo();
      return;
    case "set-selected-visible":
      store.setSelectedNodesVisible(action.visible);
      return;
    case "nudge":
      store.nudgeSelectedNodes({ dx: action.dx, dy: action.dy });
      return;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function useGlobalHotkeys(params: { store: EditorStore; enabled?: () => boolean }): void {
  const { store } = params;

  function onGlobalKeyDown(event: KeyboardEvent): void {
    const resolved = resolveHeadlessHotkey(event, {
      enabled: params.enabled ? params.enabled() : true,
      hasTextSelection: hasTextSelection(),
      isEditableTarget: isEditableTarget(event.target),
      capabilities: {
        canUndo: store.canUndo,
        canRedo: store.canRedo,
        canPaste: store.canPaste,
        selectedCount: store.selectedNodeIds.length,
      },
    });

    if (!resolved.matched) return;
    if (resolved.preventDefault && event.cancelable) {
      event.preventDefault();
    }
    if (!resolved.action) {
      return;
    }

    applyResolvedHotkeyAction(store, resolved.action);
  }

  onMounted(() => {
    window.addEventListener("keydown", onGlobalKeyDown);
  });

  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onGlobalKeyDown);
  });
}
