import type { EditorDocument } from "../types/schema";
import { resolveIssuedDocumentCommand } from "./commandIssuer";
import { CommandHistoryLedger } from "./history";
import {
  areEditorDocumentsEqual,
  cloneAndFreezeJsonValue,
  cloneEditorDocument,
  commitEditorDocument,
  normalizeEditorDocument,
  type CommittedEditorDocument,
  validateEditorDocument,
} from "./documentValue";
import type {
  AnyReadonlyJsonValue,
  DocumentChangeEvent,
  DocumentCommand,
  DocumentCommandExecutionResult,
  DocumentCommandFailureReason,
  DocumentCommandSelectionHint,
  DocumentTaskRollbackReason,
  DocumentLifecycleType,
  JsonValue,
  ReadonlyEditorDocument,
} from "./types";

export interface CommandManagerSnapshot {
  readonly document: ReadonlyEditorDocument;
  readonly documentRevision: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type CommandManagerNavigationResult =
  | { readonly status: "changed" }
  | { readonly status: "no-op" }
  | {
      readonly status: "failed";
      readonly reason: "reentrant" | "task-active";
      readonly message: string;
    };

export type CommandManagerLifecycleResult =
  | { readonly status: "applied"; readonly documentChanged: boolean }
  | {
      readonly status: "failed";
      readonly reason: "invalid-document" | "reentrant" | "task-active";
      readonly message: string;
    };

export interface CommandManagerListenerError {
  readonly channel: "document-change" | "snapshot-invalidation";
  readonly operation:
    | "execute"
    | "undo"
    | "redo"
    | "reset"
    | "task-begin"
    | "task-commit"
    | "task-rollback";
  readonly message: string;
}

export type CommandManagerSnapshotListener = () => void;

export type CommandManagerDocumentChangeListener = (event: DocumentChangeEvent) => void;

export type CommandManagerListenerErrorObserver = (diagnostic: CommandManagerListenerError) => void;

export interface CommandManagerOptions {
  readonly now?: () => number;
  readonly onListenerError?: CommandManagerListenerErrorObserver;
}

export interface CommandManagerResetOptions {
  readonly lifecycleType: DocumentLifecycleType;
  readonly reason: string;
}

declare const commandManagerTaskHandleBrand: unique symbol;

export interface CommandManagerTaskHandle {
  readonly [commandManagerTaskHandleBrand]: never;
}

export interface CommandManagerTaskMetadata {
  readonly taskId: string;
}

export type CommandManagerTaskStartResult =
  | { readonly status: "started"; readonly task: CommandManagerTaskHandle }
  | {
      readonly status: "failed";
      readonly reason: "invalid-metadata" | "reentrant" | "task-active";
      readonly message: string;
    };

export type CommandManagerTaskCommitResult =
  | {
      readonly status: "committed";
      readonly commandCount: number;
      readonly documentChanged: boolean;
    }
  | {
      readonly status: "failed";
      readonly reason: "commit-error" | "invalid-task" | "reentrant";
      readonly message: string;
    };

export type CommandManagerTaskRollbackResult =
  | {
      readonly status: "rolled-back";
      readonly commandCount: number;
      readonly documentChanged: boolean;
      readonly reason: DocumentTaskRollbackReason;
    }
  | {
      readonly status: "failed";
      readonly reason: "invalid-reason" | "invalid-task" | "reentrant";
      readonly message: string;
    };

const LISTENER_ERROR_FALLBACK_MESSAGE = "Listener threw an unavailable error";

function invalidInitialDocument(path: string, message: string): TypeError {
  return new TypeError(`Invalid initial document at ${path}: ${message}`);
}

function prepareInitialDocument(initialDocument: unknown): EditorDocument {
  const decoded = validateEditorDocument(initialDocument);
  if (!decoded.ok) {
    throw invalidInitialDocument(decoded.error.path, decoded.error.message);
  }

  const normalized = normalizeEditorDocument(decoded.value);
  const validated = validateEditorDocument(normalized);
  if (!validated.ok) {
    throw invalidInitialDocument(validated.error.path, validated.error.message);
  }
  return normalized;
}

interface PreparedCommandOutcome {
  readonly output?: AnyReadonlyJsonValue;
  readonly selectionHint?: DocumentCommandSelectionHint;
}

type CommandManagerMutationPhase = "idle" | "preparing" | "dispatching";

type CommandOutcomePreparationResult =
  | { readonly ok: true; readonly value: PreparedCommandOutcome }
  | { readonly ok: false; readonly message: string };

function commandFailure<TOutput extends JsonValue>(
  reason: DocumentCommandFailureReason,
  message: string,
): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({ status: "failed" as const, reason, message });
}

function commandNoOp<TOutput extends JsonValue>(): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({ status: "no-op" as const });
}

function navigationFailure(message: string): CommandManagerNavigationResult {
  return Object.freeze({ status: "failed" as const, reason: "reentrant" as const, message });
}

function navigationTaskActiveFailure(): CommandManagerNavigationResult {
  return Object.freeze({
    status: "failed" as const,
    reason: "task-active" as const,
    message: "A CommandManager task is active",
  });
}

function navigationNoOp(): CommandManagerNavigationResult {
  return Object.freeze({ status: "no-op" as const });
}

function navigationChanged(): CommandManagerNavigationResult {
  return Object.freeze({ status: "changed" as const });
}

function lifecycleFailure(message: string): CommandManagerLifecycleResult {
  return Object.freeze({ status: "failed" as const, reason: "invalid-document" as const, message });
}

function lifecycleReentrantFailure(): CommandManagerLifecycleResult {
  return Object.freeze({
    status: "failed" as const,
    reason: "reentrant" as const,
    message: "CommandManager mutation is already in progress",
  });
}

function lifecycleTaskActiveFailure(): CommandManagerLifecycleResult {
  return Object.freeze({
    status: "failed" as const,
    reason: "task-active" as const,
    message: "A CommandManager task is active",
  });
}

function lifecycleApplied(documentChanged: boolean): CommandManagerLifecycleResult {
  return Object.freeze({ status: "applied" as const, documentChanged });
}

function taskFailure<TReason extends string>(
  reason: TReason,
  message: string,
): Readonly<{ status: "failed"; reason: TReason; message: string }> {
  return Object.freeze({ status: "failed" as const, reason, message });
}

type PreparedTaskMetadata =
  | { readonly ok: true; readonly metadata: CommandManagerTaskMetadata }
  | { readonly ok: false; readonly message: string };

function prepareTaskMetadata(value: unknown): PreparedTaskMetadata {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Task metadata must be an object" };
  }
  let taskId: unknown;
  try {
    taskId = Reflect.get(value, "taskId");
  } catch {
    return { ok: false, message: "Could not inspect task metadata" };
  }
  if (typeof taskId !== "string" || taskId.trim().length === 0) {
    return { ok: false, message: "Task ID must be a non-blank string" };
  }
  return { ok: true, metadata: Object.freeze({ taskId }) };
}

function isTaskRollbackReason(value: unknown): value is DocumentTaskRollbackReason {
  return value === "cancelled" || value === "command-failed" || value === "execution-error";
}

interface ActiveCommandManagerTask {
  readonly handle: CommandManagerTaskHandle;
  readonly metadata: CommandManagerTaskMetadata;
  readonly beforeDocument: CommittedEditorDocument;
  readonly beforeRevision: number;
  commandCount: number;
}

function createCommandManagerSnapshot(
  document: ReadonlyEditorDocument,
  documentRevision: number,
  canUndo: boolean,
  canRedo: boolean,
): CommandManagerSnapshot {
  return Object.freeze({ document, documentRevision, canUndo, canRedo });
}

type PreparedResetDocumentResult =
  | { readonly ok: true; readonly document: EditorDocument }
  | { readonly ok: false; readonly message: string };

function prepareResetDocument(value: unknown): PreparedResetDocumentResult {
  const decoded = validateEditorDocument(value);
  if (!decoded.ok) {
    return {
      ok: false,
      message: `Invalid reset document at ${decoded.error.path}: ${decoded.error.message}`,
    };
  }

  let normalized: EditorDocument;
  try {
    normalized = normalizeEditorDocument(decoded.value);
  } catch {
    return { ok: false, message: "Reset document could not be normalized" };
  }

  const validated = validateEditorDocument(normalized);
  if (!validated.ok) {
    return {
      ok: false,
      message: `Invalid reset document at ${validated.error.path}: ${validated.error.message}`,
    };
  }
  return { ok: true, document: normalized };
}

export function formatListenerErrorMessage(thrownValue: unknown): string {
  try {
    if (!(thrownValue instanceof Error)) return LISTENER_ERROR_FALLBACK_MESSAGE;
    const message = Reflect.get(thrownValue, "message") as unknown;
    if (typeof message !== "string" || message.length === 0) {
      return LISTENER_ERROR_FALLBACK_MESSAGE;
    }
    return message;
  } catch {
    return LISTENER_ERROR_FALLBACK_MESSAGE;
  }
}

function commandChangeEvent(
  operation: "execute" | "undo" | "redo",
  commandType: string,
  revision: number,
  document: ReadonlyEditorDocument,
): DocumentChangeEvent {
  return Object.freeze({
    kind: "command" as const,
    operation,
    commandType,
    revision,
    document,
  });
}

function lifecycleChangeEvent(
  lifecycleType: DocumentLifecycleType,
  reason: string,
  revision: number,
  document: ReadonlyEditorDocument,
): DocumentChangeEvent {
  return Object.freeze({
    kind: "lifecycle" as const,
    lifecycleType,
    reason,
    revision,
    document,
  });
}

function taskRollbackChangeEvent(
  taskId: string,
  reason: DocumentTaskRollbackReason,
  revision: number,
  document: ReadonlyEditorDocument,
): DocumentChangeEvent {
  return Object.freeze({
    kind: "task" as const,
    operation: "rollback" as const,
    taskId,
    reason,
    revision,
    document,
  });
}

function invalidJsonValueMessage(
  label: "output" | "selection hint",
  error: { readonly category: string; readonly path: string },
): string {
  return `Invalid command ${label}: ${error.category} at ${error.path}`;
}

function prepareSelectionHint(value: unknown): CommandOutcomePreparationResult {
  if (value === undefined) return { ok: true, value: {} };

  const isolated = cloneAndFreezeJsonValue(value);
  if (!isolated.ok) {
    return {
      ok: false,
      message: invalidJsonValueMessage("selection hint", isolated.error),
    };
  }

  const hint = isolated.value;
  if (typeof hint !== "object" || hint === null || Array.isArray(hint)) {
    return { ok: false, message: "Invalid command selection hint: expected an object" };
  }

  const hintObject = hint as { readonly [key: string]: AnyReadonlyJsonValue };
  const keys = Object.keys(hintObject);
  if (keys.length !== 2 || !keys.includes("kind") || !keys.includes("nodeIds")) {
    return {
      ok: false,
      message: "Invalid command selection hint: expected only kind and nodeIds",
    };
  }

  const kind = hintObject.kind;
  const nodeIds = hintObject.nodeIds;
  if (kind !== "replace") {
    return { ok: false, message: "Invalid command selection hint kind" };
  }
  if (!Array.isArray(nodeIds)) {
    return { ok: false, message: "Invalid command selection hint nodeIds" };
  }
  for (const nodeId of nodeIds) {
    if (typeof nodeId !== "string" || nodeId.trim().length === 0) {
      return { ok: false, message: "Invalid command selection hint node ID" };
    }
  }

  return {
    ok: true,
    value: { selectionHint: hint as unknown as DocumentCommandSelectionHint },
  };
}

function prepareCommandOutcome(outcome: unknown): CommandOutcomePreparationResult {
  if (typeof outcome !== "object" || outcome === null || Array.isArray(outcome)) {
    return { ok: false, message: "Command executor returned an invalid outcome" };
  }

  let prototype: object | null;
  let output: unknown;
  let selectionHint: unknown;
  try {
    prototype = Object.getPrototypeOf(outcome) as object | null;
    output = Reflect.get(outcome, "output");
    selectionHint = Reflect.get(outcome, "selectionHint");
  } catch {
    return { ok: false, message: "Could not inspect command outcome" };
  }

  if (prototype !== Object.prototype && prototype !== null) {
    return { ok: false, message: "Command executor returned an invalid outcome" };
  }

  let frozenOutput: AnyReadonlyJsonValue | undefined;
  if (output !== undefined) {
    const isolatedOutput = cloneAndFreezeJsonValue(output);
    if (!isolatedOutput.ok) {
      return {
        ok: false,
        message: invalidJsonValueMessage("output", isolatedOutput.error),
      };
    }
    frozenOutput = isolatedOutput.value;
  }

  const preparedHint = prepareSelectionHint(selectionHint);
  if (!preparedHint.ok) return preparedHint;

  return {
    ok: true,
    value: {
      ...(frozenOutput === undefined ? {} : { output: frozenOutput }),
      ...preparedHint.value,
    },
  };
}

function changedCommandResult<TOutput extends JsonValue>(
  prepared: PreparedCommandOutcome,
): DocumentCommandExecutionResult<TOutput> {
  const result = {
    status: "changed" as const,
    ...(prepared.output === undefined ? {} : { output: prepared.output }),
    ...(prepared.selectionHint === undefined ? {} : { selectionHint: prepared.selectionHint }),
  };
  return Object.freeze(result) as unknown as DocumentCommandExecutionResult<TOutput>;
}

export class CommandManager {
  readonly #history = new CommandHistoryLedger();
  readonly #now: () => number;
  readonly #onListenerError: CommandManagerListenerErrorObserver | undefined;
  readonly #snapshotListeners = new Set<CommandManagerSnapshotListener>();
  readonly #documentChangeListeners = new Set<CommandManagerDocumentChangeListener>();
  #mutationPhase: CommandManagerMutationPhase = "idle";
  #pendingMergeBreak = false;
  #documentRevision = 0;
  #currentDocument: CommittedEditorDocument;
  #snapshotCache: CommandManagerSnapshot;
  #activeTask: ActiveCommandManagerTask | null = null;

  constructor(initialDocument: EditorDocument, options: CommandManagerOptions = {}) {
    this.#now = options.now ?? Date.now;
    this.#onListenerError = options.onListenerError;
    this.#currentDocument = commitEditorDocument(prepareInitialDocument(initialDocument));
    this.#snapshotCache = createCommandManagerSnapshot(
      this.#currentDocument,
      this.#documentRevision,
      this.#history.canUndo,
      this.#history.canRedo,
    );
  }

  getSnapshot(): CommandManagerSnapshot {
    return this.#snapshotCache;
  }

  subscribe(listener: CommandManagerSnapshotListener): () => void {
    this.#snapshotListeners.add(listener);
    let isSubscribed = true;
    return () => {
      if (!isSubscribed) return;
      isSubscribed = false;
      this.#snapshotListeners.delete(listener);
    };
  }

  subscribeDocumentChanges(listener: CommandManagerDocumentChangeListener): () => void {
    this.#documentChangeListeners.add(listener);
    let isSubscribed = true;
    return () => {
      if (!isSubscribed) return;
      isSubscribed = false;
      this.#documentChangeListeners.delete(listener);
    };
  }

  beginTask(metadata: CommandManagerTaskMetadata): CommandManagerTaskStartResult {
    if (this.#mutationPhase !== "idle") {
      return taskFailure("reentrant", "CommandManager mutation is already in progress");
    }
    if (this.#activeTask) {
      return taskFailure("task-active", "A CommandManager task is already active");
    }
    const preparedMetadata = prepareTaskMetadata(metadata);
    if (!preparedMetadata.ok) return taskFailure("invalid-metadata", preparedMetadata.message);

    this.#mutationPhase = "preparing";
    try {
      const handle = Object.freeze({}) as CommandManagerTaskHandle;
      this.#activeTask = {
        handle,
        metadata: preparedMetadata.metadata,
        beforeDocument: this.#currentDocument,
        beforeRevision: this.#documentRevision,
        commandCount: 0,
      };
      this.#snapshotCache = createCommandManagerSnapshot(
        this.#currentDocument,
        this.#documentRevision,
        false,
        false,
      );
      const result = Object.freeze({ status: "started" as const, task: handle });
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("task-begin", null);
      return result;
    } finally {
      this.#mutationPhase = "idle";
    }
  }

  execute<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
  ): DocumentCommandExecutionResult<TOutput> {
    if (this.#activeTask) {
      return commandFailure("task-active", "A CommandManager task is active");
    }
    return this.#executeCommand(command, null);
  }

  executeInTask<TOutput extends JsonValue>(
    task: CommandManagerTaskHandle,
    command: DocumentCommand<TOutput>,
  ): DocumentCommandExecutionResult<TOutput> {
    const activeTask = this.#activeTask;
    if (!activeTask || activeTask.handle !== task) {
      return commandFailure("invalid-task", "Task handle is not active for this CommandManager");
    }
    const result = this.#executeCommand(command, activeTask);
    if (result.status === "failed" && result.reason !== "reentrant") {
      const rollback = this.rollbackTask(task, "command-failed");
      if (rollback.status !== "rolled-back") {
        return commandFailure(
          "rollback-error",
          "Task command failed and rollback could not be confirmed",
        );
      }
    }
    return result;
  }

  #executeCommand<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
    task: ActiveCommandManagerTask | null,
  ): DocumentCommandExecutionResult<TOutput> {
    if (this.#mutationPhase !== "idle") {
      return commandFailure("reentrant", "CommandManager mutation is already in progress");
    }
    const resolved = resolveIssuedDocumentCommand(command);
    if (!resolved) {
      return commandFailure("invalid-command", "Command was not issued by editor-core");
    }

    this.#mutationPhase = "preparing";
    try {
      let draft: EditorDocument;
      try {
        draft = cloneEditorDocument(this.#currentDocument);
      } catch {
        return commandFailure("execution-error", "Could not prepare command draft");
      }

      let outcome: unknown;
      try {
        outcome = resolved.executor(draft, resolved.intent);
      } catch {
        return commandFailure("execution-error", "Command executor failed");
      }

      let normalized: EditorDocument;
      try {
        normalized = normalizeEditorDocument(draft);
      } catch {
        return commandFailure(
          "invalid-document",
          "Command produced an invalid document during normalization",
        );
      }

      const validated = validateEditorDocument(normalized);
      if (!validated.ok) {
        return commandFailure(
          "invalid-document",
          `Invalid command document at ${validated.error.path}: ${validated.error.message}`,
        );
      }
      const candidate = normalized;

      let isNoOp: boolean;
      try {
        isNoOp = areEditorDocumentsEqual(this.#currentDocument, candidate);
      } catch {
        return commandFailure("execution-error", "Could not compare command document");
      }
      if (isNoOp) return commandNoOp();

      const preparedOutcome = prepareCommandOutcome(outcome);
      if (!preparedOutcome.ok) {
        return commandFailure("execution-error", preparedOutcome.message);
      }

      const nextRevision = this.#documentRevision + 1;
      let nextDocument: CommittedEditorDocument;
      try {
        nextDocument = commitEditorDocument(candidate);
      } catch {
        return commandFailure("execution-error", "Could not prepare command snapshot");
      }
      const nextSnapshot = createCommandManagerSnapshot(
        nextDocument,
        nextRevision,
        task === null,
        false,
      );
      const result = changedCommandResult<TOutput>(preparedOutcome.value);
      const event = commandChangeEvent("execute", command.type, nextRevision, nextDocument);

      if (!task) {
        let committedAt: number;
        try {
          committedAt = this.#now();
        } catch {
          return commandFailure("execution-error", "Command clock failed");
        }
        if (!Number.isFinite(committedAt)) {
          return commandFailure("execution-error", "Command clock returned a non-finite timestamp");
        }
        try {
          this.#history.appendOrMerge({
            before: this.#currentDocument,
            after: nextDocument,
            commandType: command.type,
            merge: command.merge,
            committedAt,
            forceNewChain: this.#pendingMergeBreak,
          });
        } catch {
          return commandFailure("execution-error", "Could not record command history");
        }
      }

      // All potentially failing preparation is complete before this state replacement.
      this.#currentDocument = nextDocument;
      this.#documentRevision = nextRevision;
      this.#snapshotCache = nextSnapshot;
      if (task) task.commandCount += 1;
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("execute", event);
      return result;
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  commitTask(task: CommandManagerTaskHandle): CommandManagerTaskCommitResult {
    if (this.#mutationPhase !== "idle") {
      return taskFailure("reentrant", "CommandManager mutation is already in progress");
    }
    const activeTask = this.#activeTask;
    if (!activeTask || activeTask.handle !== task) {
      return taskFailure("invalid-task", "Task handle is not active for this CommandManager");
    }
    this.#mutationPhase = "preparing";
    try {
      if (activeTask.commandCount === 0) {
        this.#activeTask = null;
        this.#snapshotCache = createCommandManagerSnapshot(
          this.#currentDocument,
          this.#documentRevision,
          this.#history.canUndo,
          this.#history.canRedo,
        );
        const result = Object.freeze({
          status: "committed",
          commandCount: 0,
          documentChanged: false,
        });
        this.#mutationPhase = "dispatching";
        this.#dispatchListeners("task-commit", null);
        return result;
      }

      let committedAt: number;
      try {
        committedAt = this.#now();
      } catch {
        return taskFailure("commit-error", "Task commit clock failed");
      }
      if (!Number.isFinite(committedAt)) {
        return taskFailure("commit-error", "Task commit clock returned a non-finite timestamp");
      }

      try {
        this.#history.appendOrMerge({
          before: activeTask.beforeDocument,
          after: this.#currentDocument,
          commandType: `task:${activeTask.metadata.taskId}`,
          committedAt,
          forceNewChain: true,
        });
      } catch {
        return taskFailure("commit-error", "Could not record task history");
      }

      this.#activeTask = null;
      this.#snapshotCache = createCommandManagerSnapshot(
        this.#currentDocument,
        this.#documentRevision,
        this.#history.canUndo,
        this.#history.canRedo,
      );
      const result = Object.freeze({
        status: "committed" as const,
        commandCount: activeTask.commandCount,
        documentChanged: true,
      });
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("task-commit", null);
      return result;
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  rollbackTask(
    task: CommandManagerTaskHandle,
    reason: DocumentTaskRollbackReason,
  ): CommandManagerTaskRollbackResult {
    if (this.#mutationPhase !== "idle") {
      return taskFailure("reentrant", "CommandManager mutation is already in progress");
    }
    const activeTask = this.#activeTask;
    if (!activeTask || activeTask.handle !== task) {
      return taskFailure("invalid-task", "Task handle is not active for this CommandManager");
    }
    if (!isTaskRollbackReason(reason)) {
      return taskFailure("invalid-reason", "Task rollback reason is invalid");
    }

    this.#mutationPhase = "preparing";
    try {
      const documentChanged = activeTask.commandCount > 0;
      this.#activeTask = null;
      if (!documentChanged) {
        this.#snapshotCache = createCommandManagerSnapshot(
          this.#currentDocument,
          this.#documentRevision,
          this.#history.canUndo,
          this.#history.canRedo,
        );
        const result = Object.freeze({
          status: "rolled-back",
          commandCount: 0,
          documentChanged: false,
          reason,
        });
        this.#mutationPhase = "dispatching";
        this.#dispatchListeners("task-rollback", null);
        return result;
      }

      // Restoration only swaps previously committed immutable references; listener errors are
      // reported separately after the restored snapshot becomes authoritative.
      this.#currentDocument = activeTask.beforeDocument;
      this.#documentRevision = activeTask.beforeRevision;
      this.#snapshotCache = createCommandManagerSnapshot(
        activeTask.beforeDocument,
        activeTask.beforeRevision,
        this.#history.canUndo,
        this.#history.canRedo,
      );
      const event = taskRollbackChangeEvent(
        activeTask.metadata.taskId,
        reason,
        activeTask.beforeRevision,
        activeTask.beforeDocument,
      );
      const result = Object.freeze({
        status: "rolled-back" as const,
        commandCount: activeTask.commandCount,
        documentChanged: true,
        reason,
      });
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("task-rollback", event);
      return result;
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  undo(): CommandManagerNavigationResult {
    return this.#navigate("undo");
  }

  redo(): CommandManagerNavigationResult {
    return this.#navigate("redo");
  }

  #navigate(operation: "undo" | "redo"): CommandManagerNavigationResult {
    if (this.#mutationPhase !== "idle") {
      return navigationFailure("CommandManager mutation is already in progress");
    }
    if (this.#activeTask) return navigationTaskActiveFailure();

    this.#mutationPhase = "preparing";
    try {
      const candidate = operation === "undo" ? this.#history.peekUndo() : this.#history.peekRedo();
      if (!candidate) return navigationNoOp();

      const nextRevision = this.#documentRevision + 1;
      const event = commandChangeEvent(
        operation,
        candidate.commandType,
        nextRevision,
        candidate.document,
      );

      const committed =
        operation === "undo" ? this.#history.commitUndo() : this.#history.commitRedo();
      if (!committed) {
        throw new Error(`Command history changed during ${operation}`);
      }

      this.#currentDocument = candidate.document;
      this.#documentRevision = nextRevision;
      this.#snapshotCache = createCommandManagerSnapshot(
        candidate.document,
        nextRevision,
        this.#history.canUndo,
        this.#history.canRedo,
      );
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners(operation, event);
      return navigationChanged();
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  breakMerge(): void {
    if (this.#activeTask) return;
    if (this.#mutationPhase === "preparing") {
      this.#pendingMergeBreak = true;
      return;
    }
    this.#history.breakMerge();
  }

  resetDocument(
    document: EditorDocument,
    options: CommandManagerResetOptions,
  ): CommandManagerLifecycleResult {
    if (this.#mutationPhase !== "idle") return lifecycleReentrantFailure();
    if (this.#activeTask) return lifecycleTaskActiveFailure();

    this.#mutationPhase = "preparing";
    try {
      let lifecycleType: unknown;
      let reason: unknown;
      try {
        lifecycleType = Reflect.get(options, "lifecycleType");
        reason = Reflect.get(options, "reason");
      } catch {
        return lifecycleFailure("Could not inspect reset lifecycle metadata");
      }
      if (
        (lifecycleType !== "replace" && lifecycleType !== "reset") ||
        typeof reason !== "string"
      ) {
        return lifecycleFailure("Invalid reset lifecycle metadata");
      }

      const prepared = prepareResetDocument(document);
      if (!prepared.ok) return lifecycleFailure(prepared.message);

      let documentChanged: boolean;
      try {
        documentChanged = !areEditorDocumentsEqual(this.#currentDocument, prepared.document);
      } catch {
        return lifecycleFailure("Could not compare reset document");
      }

      if (!documentChanged) {
        const result = lifecycleApplied(false);
        const nextSnapshot = createCommandManagerSnapshot(
          this.#currentDocument,
          this.#documentRevision,
          false,
          false,
        );

        this.#history.clear();
        this.#snapshotCache = nextSnapshot;
        this.#mutationPhase = "dispatching";
        this.#dispatchListeners("reset", null);
        return result;
      }

      const nextRevision = this.#documentRevision + 1;
      let nextDocument: CommittedEditorDocument;
      try {
        nextDocument = commitEditorDocument(prepared.document);
      } catch {
        return lifecycleFailure("Could not prepare reset document snapshot");
      }
      const result = lifecycleApplied(true);
      const nextSnapshot = createCommandManagerSnapshot(nextDocument, nextRevision, false, false);
      const event = lifecycleChangeEvent(lifecycleType, reason, nextRevision, nextDocument);

      this.#history.clear();
      this.#currentDocument = nextDocument;
      this.#documentRevision = nextRevision;
      this.#snapshotCache = nextSnapshot;
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("reset", event);
      return result;
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  #dispatchListeners(
    operation: CommandManagerListenerError["operation"],
    event: DocumentChangeEvent | null,
  ): void {
    const documentListeners = [...this.#documentChangeListeners];
    const snapshotListeners = [...this.#snapshotListeners];

    if (event) {
      for (const listener of documentListeners) {
        try {
          listener(event);
        } catch (error) {
          this.#reportListenerError("document-change", operation, error);
        }
      }
    }
    for (const listener of snapshotListeners) {
      try {
        listener();
      } catch (error) {
        this.#reportListenerError("snapshot-invalidation", operation, error);
      }
    }
  }

  #reportListenerError(
    channel: CommandManagerListenerError["channel"],
    operation: CommandManagerListenerError["operation"],
    thrownValue: unknown,
  ): void {
    if (!this.#onListenerError) return;
    const diagnostic = Object.freeze({
      channel,
      operation,
      message: formatListenerErrorMessage(thrownValue),
    });
    try {
      this.#onListenerError(diagnostic);
    } catch {
      // Listener diagnostics cannot change the committed operation result.
    }
  }
}
