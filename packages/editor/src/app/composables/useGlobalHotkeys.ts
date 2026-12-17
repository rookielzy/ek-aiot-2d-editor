import { onBeforeUnmount, onMounted } from "vue";
import { createWindowHotkeysController, type SelectedBindingTarget } from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../../stores/editor.store";
import { isEditableTarget } from "../../utils/dom";

export function useGlobalHotkeys(params: {
  store: EditorStore;
  selectedBinding?: () => SelectedBindingTarget;
  clearBinding?: () => void;
  enabled?: () => boolean;
}): void {
  const { store } = params;
  const controller = createWindowHotkeysController({
    enabled: () => (params.enabled ? params.enabled() : true),
    hasTextSelection: () => {
      const selection = window.getSelection();
      return (selection?.toString().trim().length ?? 0) > 0;
    },
    isEditableTarget,
    getCapabilities: () => ({
      canUndo: store.canUndo,
      canRedo: store.canRedo,
      canPaste: store.canPaste,
      selectedCount: store.selectedNodeIds.length,
    }),
    onSelectionKey: (key) => {
      const target = params.selectedBinding?.();
      if (!target) return false;
      if (key !== "Escape") store.removeNodeDataBinding(target);
      params.clearBinding?.();
      return true;
    },
    dispatch: (action) => store.dispatchHotkeyAction(action),
  });

  onMounted(() => {
    controller.start();
  });

  onBeforeUnmount(() => {
    controller.stop();
  });
}
