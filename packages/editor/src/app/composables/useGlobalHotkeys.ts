import { onBeforeUnmount, onMounted } from "vue";

import { useEditorStore } from "../../stores/editor.store";
import { isEditableTarget } from "../../utils/dom";

function hasTextSelection(): boolean {
  const selection = window.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

export function useGlobalHotkeys(): void {
  const store = useEditorStore();

  function onGlobalKeyDown(event: KeyboardEvent): void {
    if (isEditableTarget(event.target)) return;

    const key = event.key.toLowerCase();

    if (key === "delete") {
      if (store.selectedNodeIds.length === 0) return;
      if (event.cancelable) event.preventDefault();
      store.deleteSelectedNodes();
      return;
    }

    const plainHotkey = !event.metaKey && !event.ctrlKey && !event.altKey;
    if (plainHotkey && key === "h") {
      if (store.selectedNodeIds.length < 2) return;
      if (event.cancelable) event.preventDefault();
      store.setSelectedNodesVisible(event.shiftKey);
      return;
    }

    const modifierPressed = event.metaKey || event.ctrlKey;

    if (modifierPressed && key === "c") {
      if (hasTextSelection()) return;
      if (store.selectedNodeIds.length === 0) return;
      if (event.cancelable) event.preventDefault();
      store.copySelectedNodes();
      return;
    }

    if (modifierPressed && key === "v") {
      if (!store.canPaste) return;
      if (event.cancelable) event.preventDefault();
      store.pasteClipboard();
      return;
    }

    if (event.metaKey) {
      if (key === "z" && !event.shiftKey) {
        if (!store.canUndo) return;
        if (event.cancelable) event.preventDefault();
        store.undo();
        return;
      }

      if (key === "z" && event.shiftKey) {
        if (!store.canRedo) return;
        if (event.cancelable) event.preventDefault();
        store.redo();
      }
      return;
    }

    if (!event.ctrlKey) return;

    if (key === "z" && !event.shiftKey) {
      if (!store.canUndo) return;
      if (event.cancelable) event.preventDefault();
      store.undo();
      return;
    }

    const redoHit = key === "y" || (key === "z" && event.shiftKey);
    if (!redoHit) return;
    if (!store.canRedo) return;
    if (event.cancelable) event.preventDefault();
    store.redo();
  }

  onMounted(() => {
    window.addEventListener("keydown", onGlobalKeyDown);
  });

  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onGlobalKeyDown);
  });
}
