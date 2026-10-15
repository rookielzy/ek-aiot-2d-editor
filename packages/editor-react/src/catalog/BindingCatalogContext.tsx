import {
  createBindingValidationSession,
  type BindingCatalog,
  type BindingValidationSession,
  type ObservedBindingIndex,
} from "@ek-aiot/2d-editor-core";
import {
  createContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useEditorController } from "../hooks/useEditorController";

export const BindingCatalogContext = createContext<{
  catalog?: BindingCatalog | null;
  epoch: number;
  scope?: object;
  observed?: ObservedBindingIndex | null;
  validation?: BindingValidationSession | null;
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
  // Exact existence checks shared across every picker so a measurement referenced by a binding and
  // a rule resolves once. Transient: never written to the document.
  const validation = useMemo(() => createBindingValidationSession(catalog), [catalog]);
  useEffect(() => () => validation.dispose(), [validation]);
  // A new document discards transient authoritative results; persistent catalogs stay cached.
  useEffect(() => {
    validation.invalidate();
  }, [epoch, validation]);
  useLayoutEffect(() => {
    return controller.subscribeDocumentChanges((event) => {
      if (event.kind === "lifecycle" || event.commandType === "document.replace")
        setEpoch((value) => value + 1);
    });
  }, [controller]);
  return (
    <BindingCatalogContext.Provider
      value={{ catalog, epoch, scope: controller, observed, validation }}
    >
      {children}
    </BindingCatalogContext.Provider>
  );
}
