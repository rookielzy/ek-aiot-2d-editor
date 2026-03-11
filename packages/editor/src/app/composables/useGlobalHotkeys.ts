import { onBeforeUnmount, onMounted } from "vue";

import type { EditorStore } from "../../stores/editor.store";
import { isEditableTarget } from "../../utils/dom";

const NUDGE_STEP = 2;
const NUDGE_FINE_STEP = 0.5;
const NUDGE_ACCELERATED_MULTIPLIER = 10;

function hasTextSelection(): boolean {
  const selection = window.getSelection();
  if (!selection) return false;
  return selection.toString().trim().length > 0;
}

function resolveNudgeDistance(event: KeyboardEvent): number {
  const base = event.altKey ? NUDGE_FINE_STEP : NUDGE_STEP;
  return event.shiftKey ? base * NUDGE_ACCELERATED_MULTIPLIER : base;
}

function resolveNudgeDelta(event: KeyboardEvent): { dx: number; dy: number } | null {
  const distance = resolveNudgeDistance(event);

  switch (event.key.toLowerCase()) {
    case "arrowup":
      return { dx: 0, dy: -distance };
    case "arrowdown":
      return { dx: 0, dy: distance };
    case "arrowleft":
      return { dx: -distance, dy: 0 };
    case "arrowright":
      return { dx: distance, dy: 0 };
    default:
      return null;
  }
}

export function useGlobalHotkeys(params: {
  store: EditorStore;
  enabled?: () => boolean;
}): void {
  const { store } = params;

  function onGlobalKeyDown(event: KeyboardEvent): void {
    if (params.enabled && !params.enabled()) return;
    if (isEditableTarget(event.target)) return;

    const key = event.key.toLowerCase();

    const nudgeDelta = !event.metaKey && !event.ctrlKey ? resolveNudgeDelta(event) : null;
    if (nudgeDelta) {
      if (event.cancelable) event.preventDefault();
      if (store.selectedNodeIds.length === 0) return;
      store.nudgeSelectedNodes(nudgeDelta);
      return;
    }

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
