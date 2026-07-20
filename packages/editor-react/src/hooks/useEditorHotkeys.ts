import {
  EditorMode,
  createWindowHotkeysController,
  type HeadlessHotkeyCapabilities,
} from "@ek-aiot/2d-editor-core";
import { useEffect, useRef } from "react";

import type { EditorController } from "../controller/editorController";
import { useEditorController } from "./useEditorController";

export type UseEditorHotkeysOptions = {
  enabled?: boolean | (() => boolean);
  window?: Window | null;
};

function resolveWindow(explicitWindow: Window | null | undefined): Window | undefined {
  if (explicitWindow === null) return undefined;
  if (explicitWindow) return explicitWindow;
  if (typeof window === "undefined") return undefined;
  return window;
}

function resolveEnabled(enabled: UseEditorHotkeysOptions["enabled"]): boolean {
  if (typeof enabled === "function") return enabled();
  return enabled !== false;
}

function getHotkeyCapabilities(controller: EditorController): HeadlessHotkeyCapabilities {
  const snapshot = controller.getSnapshot();
  return {
    canUndo: snapshot.capabilities.canUndo,
    canRedo: snapshot.capabilities.canRedo,
    canPaste: snapshot.capabilities.canPaste,
    selectedCount: snapshot.capabilities.selectedCount,
  };
}

export function useEditorHotkeys(options: UseEditorHotkeysOptions = {}): void {
  const controller = useEditorController();

  const controllerRef = useRef<EditorController>(controller);
  controllerRef.current = controller;

  const enabledRef = useRef<UseEditorHotkeysOptions["enabled"]>(options.enabled);
  enabledRef.current = options.enabled;

  useEffect(() => {
    const targetWindow = resolveWindow(options.window);
    if (!targetWindow) return;
    const hotkeysController = createWindowHotkeysController({
      window: targetWindow,
      enabled: () => {
        const currentSnapshot = controllerRef.current.getSnapshot();
        return resolveEnabled(enabledRef.current) && currentSnapshot.mode === EditorMode.EDIT;
      },
      getCapabilities: () => getHotkeyCapabilities(controllerRef.current),
      dispatch: (action) => controllerRef.current.actions.dispatchHotkeyAction(action),
    });
    hotkeysController.start();
    return () => {
      hotkeysController.stop();
    };
  }, [options.window]);
}
