import { createContext, type ReactNode, useEffect } from "react";

import { cancelEditorControllerControlDraft, type EditorController } from "./editorController";

export const EditorControllerContext = createContext<EditorController | null>(null);

export type EditorControllerProviderProps = {
  controller: EditorController;
  children?: ReactNode;
};

export function EditorControllerProvider({ controller, children }: EditorControllerProviderProps) {
  useEffect(() => {
    return () => {
      cancelEditorControllerControlDraft(controller);
    };
  }, [controller]);

  return (
    <EditorControllerContext.Provider value={controller}>
      {children}
    </EditorControllerContext.Provider>
  );
}
