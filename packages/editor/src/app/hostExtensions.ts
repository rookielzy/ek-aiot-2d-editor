import type { EditorStore } from "../stores/editor.store";
import type { EditorDocument, NodeInstance } from "../types/schema";
import type { EditorMode } from "../types/interaction";
import type { EditorLocale, EditorMessages } from "../types/ui";

/** Instance-local read context. Run synchronous edits through the live mode guard. */
export type EditorShellContext = {
  readonly edit: <Result>(operation: (store: EditorStore) => Result) => Result | undefined;
  readonly document: EditorDocument;
  readonly selectedNodeIds: readonly string[];
  readonly selectedNodes: readonly NodeInstance[];
  readonly mode: EditorMode;
  readonly editable: boolean;
  readonly locale: EditorLocale;
  readonly messages: EditorMessages;
  readonly theme: "light" | "dark";
};

export type EditorToolbarAction = {
  readonly id: string;
  readonly label: string | ((context: EditorShellContext) => string);
  /** Defaults to edit mode. Explicitly opt read-only business actions into other modes. */
  readonly modes?: readonly EditorMode[];
  readonly disabled?: boolean | ((context: EditorShellContext) => boolean);
  readonly onInvoke: (context: EditorShellContext) => void;
};

/** Each supplied field is controlled; omitted fields retain responsive shell behavior. */
export type EditorShellPanels = { resources?: boolean; properties?: boolean };
