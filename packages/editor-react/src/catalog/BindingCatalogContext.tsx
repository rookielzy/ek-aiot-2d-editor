import type { BindingCatalog, ObservedBindingIndex } from "@ek-aiot/2d-editor-core";
import { createContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useEditorController } from "../hooks/useEditorController";

export const BindingCatalogContext = createContext<{
  catalog?: BindingCatalog | null;
  epoch: number;
  scope?: object;
  observed?: ObservedBindingIndex | null;
}>({ epoch: 0 });

export function BindingCatalogProvider({
  catalog,
  observed,
  children,
}: {
  catalog?: BindingCatalog | null;
  observed?: ObservedBindingIndex | null;
  children: ReactNode;
}) {
  const controller = useEditorController();
  const [epoch, setEpoch] = useState(0);
  useLayoutEffect(() => {
    return controller.subscribeDocumentChanges((event) => {
      if (event.kind === "lifecycle" || event.commandType === "document.replace")
        setEpoch((value) => value + 1);
    });
  }, [controller]);
  return (
    <BindingCatalogContext.Provider value={{ catalog, epoch, scope: controller, observed }}>
      {children}
    </BindingCatalogContext.Provider>
  );
}
