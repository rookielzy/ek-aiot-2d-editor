import {
  createDeleteNodesCommand,
  createPasteNodesCommand,
  type PasteNodesCommandOutput,
} from "../commands/clipboardCommands";
import {
  CommandManager,
  formatListenerErrorMessage,
  readNavigationSelectionHint,
  type CommandManagerLifecycleResult,
  type CommandManagerExecuteOptions,
  type CommandManagerListenerError,
  type CommandManagerNavigationResult,
  type CommandManagerOptions,
  type CommandManagerResetOptions,
  type CommandManagerSnapshot,
} from "../commands/commandManager";
import { cloneEditorDocument, createDefaultCanvasConfig } from "../commands/documentValue";
import {
  createNudgeNodesCommand,
  createSetNodesVisibleCommand,
} from "../commands/geometryCommands";
import type {
  DeepReadonly,
  DocumentChangeEvent,
  DocumentCommand,
  DocumentCommandExecutionResult,
  JsonValue,
  ReadonlyEditorDocument,
} from "../commands/types";
import type { ResolvedHistoryTarget, ResolvedHistoryTargets } from "../commands/history";
import { createEmptyDataSources } from "../data-sources/defaults";
import type { EditorTool as EditorToolValue } from "../types/interaction";
import { EditorSchemaVersion, type EditorDocument, type MaterialItem } from "../types/schema";

import {
  copySelectedNodes as copySessionSelection,
  incrementClipboardPasteCount,
  type CopySelectedNodesResult,
} from "./clipboard";
import type { HeadlessHotkeyAction } from "./hotkeys";
import { setMaterials as setSessionMaterials } from "./materials";
import {
  clearSelection as clearSessionSelection,
  setActiveTool as setSessionActiveTool,
  setSelectedNodeIds as setSessionSelectedNodeIds,
} from "./selection";
import { selectHeadlessCapabilities, type HeadlessCapabilities } from "./selectors";
import {
  setSnappingEnabled as setSessionSnappingEnabled,
  setSnappingThresholdPx as setSessionSnappingThresholdPx,
} from "./snapping";
import {
  createHeadlessSessionState,
  getHeadlessSessionSnapshot,
  type CreateHeadlessSessionOptions,
  type HeadlessSessionMutableState,
  type HeadlessSessionSnapshot,
} from "./state";

export interface HeadlessEditorSnapshot {
  readonly revision: number;
  readonly documentRevision: number;
  readonly document: ReadonlyEditorDocument;
  readonly session: HeadlessSessionSnapshot;
  readonly capabilities: HeadlessCapabilities;
}

export type HeadlessEditorListener = () => void;
export type HeadlessEditorDocumentChangeListener = (event: DocumentChangeEvent) => void;

export type HeadlessEditorMutationOperation =
  | CommandManagerListenerError["operation"]
  | "selection"
  | "tool"
  | "snapping"
  | "materials"
  | "copy";

export interface HeadlessEditorListenerError {
  readonly channel: CommandManagerListenerError["channel"];
  readonly operation: HeadlessEditorMutationOperation;
  readonly message: string;
}

export type HeadlessEditorListenerErrorObserver = (diagnostic: HeadlessEditorListenerError) => void;

export interface CreateHeadlessEditorOptions {
  readonly initialDocument?: EditorDocument;
  readonly initialSession?: CreateHeadlessSessionOptions;
  readonly now?: CommandManagerOptions["now"];
  readonly onListenerError?: HeadlessEditorListenerErrorObserver;
}

export interface HeadlessEditor {
  getSnapshot(): HeadlessEditorSnapshot;
  exportDocument(): EditorDocument;
  subscribe(listener: HeadlessEditorListener): () => void;
  subscribeDocumentChanges(listener: HeadlessEditorDocumentChangeListener): () => void;
  execute<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
    options?: CommandManagerExecuteOptions,
  ): DocumentCommandExecutionResult<TOutput>;
  undo(): CommandManagerNavigationResult;
  redo(): CommandManagerNavigationResult;
  getResolvedHistoryTargets(): ResolvedHistoryTargets;
  undoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult;
  redoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult;
  canUndoBatch(batchId: string): boolean;
  undoBatch(batchId: string): CommandManagerNavigationResult;
  rollbackLatestBatchEntry(batchId: string): CommandManagerNavigationResult;
  resetDocument(
    document: EditorDocument,
    options: CommandManagerResetOptions,
  ): CommandManagerLifecycleResult;
  breakMerge(): void;
  setSelectedNodeIds(nodeIds: readonly string[]): boolean;
  clearSelection(): boolean;
  setActiveTool(tool: EditorToolValue): boolean;
  setSnappingEnabled(enabled: boolean): boolean;
  setSnappingThresholdPx(thresholdPx: number): boolean;
  setMaterials(materials: readonly DeepReadonly<MaterialItem>[]): boolean;
  copySelectedNodes(): CopySelectedNodesResult;
  pasteClipboard(): DocumentCommandExecutionResult<PasteNodesCommandOutput>;
  dispatchHotkeyAction(action: HeadlessHotkeyAction): void;
}

type HeadlessEditorPhase = "idle" | "mutating" | "notifying";

const REENTRANT_MESSAGE = "HeadlessEditor mutation is already in progress";
const SESSION_COPY_NO_OP: CopySelectedNodesResult = Object.freeze({
  status: "no-op",
  changed: false,
});
const COMMAND_NO_OP: DocumentCommandExecutionResult<PasteNodesCommandOutput> = Object.freeze({
  status: "no-op",
});

function createDefaultDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    dataSources: createEmptyDataSources(),
  };
}

function createSnapshot(
  revision: number,
  managerSnapshot: CommandManagerSnapshot,
  sessionSnapshot: HeadlessSessionSnapshot,
): HeadlessEditorSnapshot {
  return Object.freeze({
    revision,
    documentRevision: managerSnapshot.documentRevision,
    document: managerSnapshot.document,
    session: sessionSnapshot,
    capabilities: selectHeadlessCapabilities(sessionSnapshot, managerSnapshot),
  });
}

function managerProjectionChanged(
  before: CommandManagerSnapshot,
  after: CommandManagerSnapshot,
): boolean {
  return (
    before.document !== after.document ||
    before.documentRevision !== after.documentRevision ||
    before.canUndo !== after.canUndo ||
    before.canRedo !== after.canRedo
  );
}

function commandReentrantFailure<
  TOutput extends JsonValue,
>(): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({
    status: "failed",
    reason: "reentrant",
    message: REENTRANT_MESSAGE,
  });
}

function navigationReentrantFailure(): CommandManagerNavigationResult {
  return Object.freeze({
    status: "failed",
    reason: "reentrant",
    message: REENTRANT_MESSAGE,
  });
}

function lifecycleReentrantFailure(): CommandManagerLifecycleResult {
  return Object.freeze({
    status: "failed",
    reason: "reentrant",
    message: REENTRANT_MESSAGE,
  });
}

function pastePreparationFailure(): DocumentCommandExecutionResult<PasteNodesCommandOutput> {
  return Object.freeze({
    status: "failed",
    reason: "execution-error",
    message: "Could not prepare clipboard paste command",
  });
}

export function createHeadlessEditor(options: CreateHeadlessEditorOptions = {}): HeadlessEditor {
  const onListenerError = options.onListenerError;
  const initialDocument =
    options.initialDocument === undefined ? createDefaultDocument() : options.initialDocument;
  const manager = new CommandManager(initialDocument, {
    ...(options.now ? { now: options.now } : {}),
    ...(onListenerError ? { onListenerError } : {}),
  });
  const session: HeadlessSessionMutableState = createHeadlessSessionState(options.initialSession);
  const initialManagerSnapshot = manager.getSnapshot();
  setSessionSelectedNodeIds(
    session,
    initialManagerSnapshot.document,
    getHeadlessSessionSnapshot(session).selectedNodeIds,
  );
  if (initialManagerSnapshot.document.canvas.snapping) {
    setSessionSnappingEnabled(session, initialManagerSnapshot.document.canvas.snapping.enabled);
  }

  const snapshotListeners = new Set<HeadlessEditorListener>();
  const documentChangeListeners = new Set<HeadlessEditorDocumentChangeListener>();
  let phase: HeadlessEditorPhase = "idle";
  let revision = 0;
  let pendingDocumentEvent: DocumentChangeEvent | null = null;
  let snapshotCache = createSnapshot(
    revision,
    initialManagerSnapshot,
    getHeadlessSessionSnapshot(session),
  );

  manager.subscribeDocumentChanges((event) => {
    pendingDocumentEvent = event;
  });

  function reportListenerError(
    channel: HeadlessEditorListenerError["channel"],
    operation: HeadlessEditorMutationOperation,
    thrownValue: unknown,
  ): void {
    if (!onListenerError) return;
    const diagnostic = Object.freeze({
      channel,
      operation,
      message: formatListenerErrorMessage(thrownValue),
    });
    try {
      onListenerError(diagnostic);
    } catch {
      // Diagnostics must not change committed editor state or operation results.
    }
  }

  function notify(
    operation: HeadlessEditorMutationOperation,
    event: DocumentChangeEvent | null,
  ): void {
    const documentListeners = event ? [...documentChangeListeners] : [];
    const viewListeners = [...snapshotListeners];
    phase = "notifying";
    if (event) {
      for (const listener of documentListeners) {
        try {
          listener(event);
        } catch (error) {
          reportListenerError("document-change", operation, error);
        }
      }
    }
    for (const listener of viewListeners) {
      try {
        listener();
      } catch (error) {
        reportListenerError("snapshot-invalidation", operation, error);
      }
    }
  }

  function finishTransition(
    operation: HeadlessEditorMutationOperation,
    beforeManager: CommandManagerSnapshot,
    beforeSession: HeadlessSessionSnapshot,
  ): void {
    const afterManager = manager.getSnapshot();
    const afterSession = getHeadlessSessionSnapshot(session);
    const observableChanged =
      managerProjectionChanged(beforeManager, afterManager) || beforeSession !== afterSession;
    const event = pendingDocumentEvent;
    pendingDocumentEvent = null;
    if (!observableChanged) return;

    revision += 1;
    snapshotCache = createSnapshot(revision, afterManager, afterSession);
    notify(operation, event);
  }

  function coordinateSelection(
    document: ReadonlyEditorDocument,
    selectionHint: { readonly nodeIds: readonly string[] } | undefined,
  ): void {
    const requestedIds =
      selectionHint?.nodeIds ?? getHeadlessSessionSnapshot(session).selectedNodeIds;
    setSessionSelectedNodeIds(session, document, requestedIds);
  }

  function runDocumentMutation<TResult>(
    operation: CommandManagerListenerError["operation"],
    mutate: () => TResult,
    coordinate: (result: TResult, document: ReadonlyEditorDocument) => void,
  ): TResult {
    const beforeManager = manager.getSnapshot();
    const beforeSession = getHeadlessSessionSnapshot(session);
    pendingDocumentEvent = null;
    phase = "mutating";
    try {
      const result = mutate();
      const nextDocument = manager.getSnapshot().document;
      coordinate(result, nextDocument);
      const beforeSnappingEnabled = beforeManager.document.canvas.snapping?.enabled ?? false;
      const nextSnappingEnabled = nextDocument.canvas.snapping?.enabled ?? false;
      if (beforeSnappingEnabled !== nextSnappingEnabled) {
        setSessionSnappingEnabled(session, nextSnappingEnabled);
      }
      finishTransition(operation, beforeManager, beforeSession);
      return result;
    } finally {
      pendingDocumentEvent = null;
      phase = "idle";
    }
  }

  function runBooleanSessionMutation(
    operation: Exclude<HeadlessEditorMutationOperation, CommandManagerListenerError["operation"]>,
    mutate: () => boolean,
  ): boolean {
    if (phase !== "idle") return false;
    const beforeManager = manager.getSnapshot();
    const beforeSession = getHeadlessSessionSnapshot(session);
    phase = "mutating";
    try {
      const changed = mutate();
      if (!changed) return false;
      manager.breakMerge();
      finishTransition(operation, beforeManager, beforeSession);
      return true;
    } finally {
      phase = "idle";
    }
  }

  function execute<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
    options?: CommandManagerExecuteOptions,
  ): DocumentCommandExecutionResult<TOutput> {
    if (phase !== "idle") return commandReentrantFailure<TOutput>();
    return runDocumentMutation(
      "execute",
      () => manager.execute(command, options),
      (result, document) => {
        if (result.status === "changed") coordinateSelection(document, result.selectionHint);
      },
    );
  }

  function undo(): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "undo",
      () => manager.undo(),
      (result, document) => {
        if (result.status === "changed") coordinateSelection(document, undefined);
      },
    );
  }

  function redo(): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "redo",
      () => manager.redo(),
      (result, document) => {
        if (result.status === "changed") {
          coordinateSelection(document, readNavigationSelectionHint(result));
        }
      },
    );
  }

  function undoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "undo",
      () => manager.undoResolved(target),
      (result, document) => {
        if (result.status === "changed") coordinateSelection(document, undefined);
      },
    );
  }

  function redoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "redo",
      () => manager.redoResolved(target),
      (result, document) => {
        if (result.status === "changed") {
          coordinateSelection(document, readNavigationSelectionHint(result));
        }
      },
    );
  }

  function undoBatch(batchId: string): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "undo",
      () => manager.undoBatch(batchId),
      (result, document) => {
        if (result.status === "changed") coordinateSelection(document, undefined);
      },
    );
  }

  function rollbackLatestBatchEntry(batchId: string): CommandManagerNavigationResult {
    if (phase !== "idle") return navigationReentrantFailure();
    return runDocumentMutation(
      "undo",
      () => manager.rollbackLatestBatchEntry(batchId),
      (result, document) => {
        if (result.status === "changed") coordinateSelection(document, undefined);
      },
    );
  }

  function resetDocument(
    document: EditorDocument,
    resetOptions: CommandManagerResetOptions,
  ): CommandManagerLifecycleResult {
    if (phase !== "idle") return lifecycleReentrantFailure();
    return runDocumentMutation(
      "reset",
      () => manager.resetDocument(document, resetOptions),
      (result, nextDocument) => {
        if (result.status === "applied") coordinateSelection(nextDocument, undefined);
      },
    );
  }

  function copySelectedNodes(): CopySelectedNodesResult {
    if (phase !== "idle") return SESSION_COPY_NO_OP;
    const beforeManager = manager.getSnapshot();
    const beforeSession = getHeadlessSessionSnapshot(session);
    phase = "mutating";
    try {
      const result = copySessionSelection(session, beforeManager.document);
      if (result.status !== "copied") return result;
      manager.breakMerge();
      if (result.changed) finishTransition("copy", beforeManager, beforeSession);
      return result;
    } finally {
      phase = "idle";
    }
  }

  function pasteClipboardFromSnapshot(
    clipboard: HeadlessSessionSnapshot["clipboard"],
  ): DocumentCommandExecutionResult<PasteNodesCommandOutput> {
    if (phase !== "idle") return commandReentrantFailure<PasteNodesCommandOutput>();
    if (clipboard.nodes.length === 0) return COMMAND_NO_OP;

    let command: DocumentCommand<PasteNodesCommandOutput>;
    try {
      command = createPasteNodesCommand({
        nodes: clipboard.nodes,
        topologicalConnections: clipboard.topologicalConnections,
        ...(clipboard.dataSources !== undefined ? { dataSources: clipboard.dataSources } : {}),
        pasteCount: clipboard.pasteCount,
        materials: getHeadlessSessionSnapshot(session).materials,
      });
    } catch {
      return pastePreparationFailure();
    }

    return runDocumentMutation(
      "execute",
      () => manager.execute(command),
      (result, document) => {
        if (result.status !== "changed") return;
        coordinateSelection(document, result.selectionHint);
        incrementClipboardPasteCount(session);
      },
    );
  }

  function pasteClipboard(): DocumentCommandExecutionResult<PasteNodesCommandOutput> {
    return pasteClipboardFromSnapshot(getHeadlessSessionSnapshot(session).clipboard);
  }

  function dispatchHotkeyAction(action: HeadlessHotkeyAction): void {
    const actionSnapshot = snapshotCache;
    switch (action.kind) {
      case "copy-selected":
        copySelectedNodes();
        return;
      case "paste-clipboard":
        pasteClipboardFromSnapshot(actionSnapshot.session.clipboard);
        return;
      case "delete-selected":
        execute(createDeleteNodesCommand({ targetIds: actionSnapshot.session.selectedNodeIds }));
        return;
      case "undo":
        undo();
        return;
      case "redo":
        redo();
        return;
      case "set-selected-visible":
        execute(
          createSetNodesVisibleCommand(actionSnapshot.session.selectedNodeIds, action.visible),
        );
        return;
      case "nudge":
        execute(
          createNudgeNodesCommand(actionSnapshot.session.selectedNodeIds, {
            dx: action.dx,
            dy: action.dy,
          }),
        );
        return;
      default: {
        const exhaustive: never = action;
        return exhaustive;
      }
    }
  }

  function subscribe(listener: HeadlessEditorListener): () => void {
    snapshotListeners.add(listener);
    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeDocumentChanges(listener: HeadlessEditorDocumentChangeListener): () => void {
    documentChangeListeners.add(listener);
    return () => {
      documentChangeListeners.delete(listener);
    };
  }

  return Object.freeze({
    getSnapshot: () => snapshotCache,
    exportDocument: () => cloneEditorDocument(manager.getSnapshot().document),
    subscribe,
    subscribeDocumentChanges,
    execute,
    undo,
    redo,
    getResolvedHistoryTargets: () => manager.getResolvedHistoryTargets(),
    undoResolved,
    redoResolved,
    canUndoBatch: (batchId: string) => manager.canUndoBatch(batchId),
    undoBatch,
    rollbackLatestBatchEntry,
    resetDocument,
    breakMerge: () => {
      if (phase === "idle") manager.breakMerge();
    },
    setSelectedNodeIds: (nodeIds: readonly string[]) =>
      runBooleanSessionMutation("selection", () =>
        setSessionSelectedNodeIds(session, manager.getSnapshot().document, nodeIds),
      ),
    clearSelection: () =>
      runBooleanSessionMutation("selection", () => clearSessionSelection(session)),
    setActiveTool: (tool: EditorToolValue) =>
      runBooleanSessionMutation("tool", () => setSessionActiveTool(session, tool)),
    setSnappingEnabled: (enabled: boolean) =>
      runBooleanSessionMutation("snapping", () => setSessionSnappingEnabled(session, enabled)),
    setSnappingThresholdPx: (thresholdPx: number) =>
      runBooleanSessionMutation("snapping", () =>
        setSessionSnappingThresholdPx(session, thresholdPx),
      ),
    setMaterials: (materials: readonly DeepReadonly<MaterialItem>[]) =>
      runBooleanSessionMutation("materials", () => setSessionMaterials(session, materials)),
    copySelectedNodes,
    pasteClipboard,
    dispatchHotkeyAction,
  });
}
