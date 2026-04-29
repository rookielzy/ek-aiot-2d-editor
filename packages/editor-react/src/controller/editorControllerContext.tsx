import { createContext, type ReactNode } from "react";

import type { EditorController } from "./editorController";

export const EditorControllerContext = createContext<EditorController | null>(null);

export type EditorControllerProviderProps = {
  controller: EditorController;
  children?: ReactNode;
};

export function EditorControllerProvider({ controller, children }: EditorControllerProviderProps) {
  return (
    <EditorControllerContext.Provider value={controller}>
      {children}
    </EditorControllerContext.Provider>
  );
}
