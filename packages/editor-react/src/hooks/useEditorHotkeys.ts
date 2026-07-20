import { EditorMode, createWindowHotkeysController } from "@ek-aiot/2d-editor-core";
import { useEffect, useRef } from "react";

import type { EditorController } from "../controller/editorController";
import { useEditorController } from "./useEditorController";

export type UseEditorHotkeysOptions = {
  enabled?: boolean | (() => boolean);
  window?: Window | null;
};

function resolveEnabled(enabled: UseEditorHotkeysOptions["enabled"]): boolean {
  if (typeof enabled === "function") return enabled();
  return enabled !== false;
}

export function useEditorHotkeys(options: UseEditorHotkeysOptions = {}): void {
  const controller = useEditorController();

  const controllerRef = useRef<EditorController>(controller);
  controllerRef.current = controller;

  const enabledRef = useRef<UseEditorHotkeysOptions["enabled"]>(options.enabled);
  enabledRef.current = options.enabled;

  useEffect(() => {
    const hotkeysController = createWindowHotkeysController({
      window: options.window,
      enabled: () => {
        const currentSnapshot = controllerRef.current.getSnapshot();
        return resolveEnabled(enabledRef.current) && currentSnapshot.mode === EditorMode.EDIT;
      },
      getCapabilities: () => controllerRef.current.getSnapshot().capabilities,
      dispatch: (action) => controllerRef.current.actions.dispatchHotkeyAction(action),
    });
    hotkeysController.start();
    return () => {
      hotkeysController.stop();
    };
  }, [options.window]);
}
