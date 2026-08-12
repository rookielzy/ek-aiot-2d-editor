export * from "../commands";
export { projectConnectionPortPose } from "../geometry/connectionPortProjection";
export type {
  ConnectionPortNodeTransform,
  ConnectionPortProjectionInput,
  ConnectionPortWorldPose,
} from "../geometry/connectionPortProjection";

export { createHeadlessEditor } from "./editor";
export type {
  CreateHeadlessEditorOptions,
  HeadlessEditor,
  HeadlessEditorDocumentChangeListener,
  HeadlessEditorListener,
  HeadlessEditorListenerError,
  HeadlessEditorListenerErrorObserver,
  HeadlessEditorMutationOperation,
  HeadlessEditorSnapshot,
} from "./editor";

export type { CopySelectedNodesResult } from "./clipboard";
export type {
  CreateHeadlessSessionOptions,
  HeadlessSessionClipboardSnapshot,
  HeadlessSessionSnapshot,
} from "./state";

export {
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
  selectSelectionCount,
} from "./selectors";
export type { HeadlessCapabilities, HeadlessDocumentCapabilityProjection } from "./selectors";

export {
  createWindowHotkeysController,
  dispatchHeadlessHotkey,
  hasWindowTextSelection,
  resolveHeadlessHotkey,
} from "./hotkeys";
export type {
  CreateWindowHotkeysControllerOptions,
  DispatchHeadlessHotkeyOptions,
  DispatchHeadlessHotkeyResult,
  HeadlessHotkeyAction,
  HeadlessHotkeyCapabilities,
  HeadlessHotkeyEvent,
  ResolveHeadlessHotkeyOptions,
  ResolvedHeadlessHotkey,
  WindowHotkeysController,
} from "./hotkeys";
