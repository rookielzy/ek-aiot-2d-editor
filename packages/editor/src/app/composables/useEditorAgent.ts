import { onBeforeUnmount, shallowRef, watch, type ShallowRef } from "vue";

import type { CanvasAgentApprovalResult, CanvasAgentSnapshot } from "@ek-aiot/2d-editor-agent";

import type { EditorStore } from "../../stores/editor.store";
import { getEditorStoreRuntime } from "../../stores/editorStoreRuntime";
import type { EditorAgentConfig } from "../../types/agent";
import { createEditorAgentController, type EditorAgentController } from "../agent/editorAgentHost";

export type EditorAgentHost = {
  readonly snapshot: ShallowRef<CanvasAgentSnapshot | null>;
  readonly submit: (message: string) => Promise<void>;
  readonly respondToClarification: (answer: string) => Promise<void>;
  readonly approve: (options?: {
    readonly enhancedConfirmation?: boolean;
  }) => Promise<CanvasAgentApprovalResult>;
  readonly cancel: () => void;
  readonly reset: () => void;
};

export function useEditorAgent(input: {
  readonly store: EditorStore;
  readonly getEnabled: () => boolean;
  readonly getConfig: () => EditorAgentConfig | null;
  readonly getPromptLocale: () => string;
}): EditorAgentHost {
  const snapshot = shallowRef<CanvasAgentSnapshot | null>(null);
  let controller: EditorAgentController | null = null;
  let unsubscribe: (() => void) | null = null;

  const dispose = (): void => {
    unsubscribe?.();
    unsubscribe = null;
    controller?.dispose();
    controller = null;
    snapshot.value = null;
  };

  watch(
    [input.getEnabled, input.getConfig],
    ([enabled, config]) => {
      dispose();
      if (!enabled || !config) return;
      const editor = getEditorStoreRuntime(input.store)?.editor;
      if (!editor) throw new Error("Missing editor runtime for Canvas Agent");
      controller = createEditorAgentController({
        editor,
        config,
        getMaterials: () => input.store.materials,
        getSelection: () => input.store.selectedNodeIds,
        getPromptLocale: input.getPromptLocale,
      });
      unsubscribe = controller.runtime.subscribe((value) => {
        snapshot.value = value;
      });
    },
    { immediate: true },
  );

  onBeforeUnmount(dispose);

  const requireController = (): EditorAgentController => {
    if (!controller) throw new Error("Canvas Agent is not enabled");
    return controller;
  };

  return {
    snapshot,
    submit: (message) => requireController().submit(message),
    respondToClarification: (answer) => requireController().respondToClarification(answer),
    approve: (options) => requireController().approve(options),
    cancel: () => controller?.cancel(),
    reset: () => controller?.reset(),
  };
}
