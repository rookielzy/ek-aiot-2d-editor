import { useContext, useSyncExternalStore } from "react";

import type { EditorController, EditorControllerSnapshot } from "../controller/editorController";
import { EditorControllerContext } from "../controller/editorControllerContext";

export function useEditorController(): EditorController {
  const controller = useContext(EditorControllerContext);
  if (!controller) {
    throw new Error("useEditorController 必须在 <EditorControllerProvider> 内使用");
  }
  return controller;
}

export function useEditorSnapshot(): EditorControllerSnapshot {
  const controller = useEditorController();
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}
