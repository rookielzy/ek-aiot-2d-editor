import type { EditorDocument } from "../types/schema";
import { resolveIssuedDocumentCommand } from "./commandIssuer";
import {
  areResolvedHistoryTargetsEqual,
  CommandHistoryLedger,
  type ResolvedHistoryTarget,
  type ResolvedHistoryTargets,
} from "./history";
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
  DocumentCommandDomainError,
  DocumentCommandExecutionResult,
  DocumentCommandFailureReason,
  DocumentCommandHistoryMetadata,
  DocumentCommandSelectionHint,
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
      readonly reason: "reentrant";
      readonly message: string;
    };

export type CommandManagerLifecycleResult =
  | { readonly status: "applied"; readonly documentChanged: boolean }
  | {
      readonly status: "failed";
      readonly reason: "invalid-document" | "reentrant";
      readonly message: string;
    };

export interface CommandManagerListenerError {
  readonly channel: "document-change" | "snapshot-invalidation";
  readonly operation: "execute" | "undo" | "redo" | "reset";
  readonly message: string;
}

export type CommandManagerSnapshotListener = () => void;

export type CommandManagerDocumentChangeListener = (event: DocumentChangeEvent) => void;

export type CommandManagerListenerErrorObserver = (diagnostic: CommandManagerListenerError) => void;

export interface CommandManagerOptions {
  readonly now?: () => number;
  readonly onListenerError?: CommandManagerListenerErrorObserver;
}

export interface CommandManagerExecuteOptions {
  readonly history?: DocumentCommandHistoryMetadata;
}

type PreparedHistoryMetadataResult =
  | { readonly ok: true; readonly history?: DocumentCommandHistoryMetadata }
  | { readonly ok: false; readonly message: string };

export interface CommandManagerResetOptions {
  readonly lifecycleType: DocumentLifecycleType;
  readonly reason: string;
}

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
  readonly redoSelectionHint?: DocumentCommandSelectionHint;
}

type CommandManagerMutationPhase = "idle" | "preparing" | "dispatching";

type CommandOutcomePreparationResult =
  | { readonly ok: true; readonly value: PreparedCommandOutcome }
  | { readonly ok: false; readonly message: string };

function commandFailure<TOutput extends JsonValue>(
  reason: DocumentCommandFailureReason,
  message: string,
  domainError?: DocumentCommandDomainError,
): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({
    status: "failed" as const,
    reason,
    message,
    ...(domainError ? { domainError } : {}),
  });
}

function commandNoOp<TOutput extends JsonValue>(): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({ status: "no-op" as const });
}

function prepareHistoryMetadata(
  options: CommandManagerExecuteOptions,
): PreparedHistoryMetadataResult {
  if (typeof options !== "object" || options === null) {
    return { ok: false, message: "Command execute options must be an object" };
  }

  let history: unknown;
  try {
    history = Reflect.get(options, "history");
  } catch {
    return { ok: false, message: "Could not inspect command history metadata" };
  }
  if (history === undefined) return { ok: true };
  if (typeof history !== "object" || history === null) {
    return { ok: false, message: "Command history metadata must be an object" };
  }

  let batchId: unknown;
  let source: unknown;
  try {
    batchId = Reflect.get(history, "batchId");
    source = Reflect.get(history, "source");
  } catch {
    return { ok: false, message: "Could not inspect command history metadata" };
  }
  if (typeof batchId !== "string" || batchId.trim().length === 0) {
    return { ok: false, message: "Command history batchId must be a non-blank string" };
  }
  if (source !== "agent") {
    return { ok: false, message: 'Command history source must be "agent"' };
  }

  return { ok: true, history: Object.freeze({ batchId, source }) };
}

function navigationFailure(message: string): CommandManagerNavigationResult {
  return Object.freeze({ status: "failed" as const, reason: "reentrant" as const, message });
}

function navigationNoOp(): CommandManagerNavigationResult {
  return Object.freeze({ status: "no-op" as const });
}

const navigationSelectionHints = new WeakMap<object, DocumentCommandSelectionHint>();

function navigationChanged(
  selectionHint?: DocumentCommandSelectionHint,
): CommandManagerNavigationResult {
  const result = Object.freeze({ status: "changed" as const });
  if (selectionHint) navigationSelectionHints.set(result, selectionHint);
  return result;
}

/** Package-private metadata bridge for the HeadlessEditor session coordinator. */
export function readNavigationSelectionHint(
  result: CommandManagerNavigationResult,
): DocumentCommandSelectionHint | undefined {
  return navigationSelectionHints.get(result);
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

function lifecycleApplied(documentChanged: boolean): CommandManagerLifecycleResult {
  return Object.freeze({ status: "applied" as const, documentChanged });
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

type DomainErrorPreparationResult =
  | { readonly ok: true; readonly value?: DocumentCommandDomainError }
  | { readonly ok: false; readonly message: string };

function prepareCommandDomainError(outcome: unknown): DomainErrorPreparationResult {
  if (typeof outcome !== "object" || outcome === null || Array.isArray(outcome)) {
    return { ok: false, message: "Command executor returned an invalid outcome" };
  }
  const prototype = Object.getPrototypeOf(outcome) as object | null;
  if (prototype !== Object.prototype && prototype !== null) {
    return { ok: false, message: "Command executor returned an invalid outcome" };
  }

  let domainError: unknown;
  try {
    domainError = Reflect.get(outcome, "domainError");
  } catch {
    return { ok: false, message: "Could not inspect command outcome" };
  }
  if (domainError === undefined) return { ok: true };

  let output: unknown;
  let selectionHint: unknown;
  let redoSelectionHint: unknown;
  try {
    output = Reflect.get(outcome, "output");
    selectionHint = Reflect.get(outcome, "selectionHint");
    redoSelectionHint = Reflect.get(outcome, "redoSelectionHint");
  } catch {
    return { ok: false, message: "Could not inspect command outcome" };
  }
  if (output !== undefined || selectionHint !== undefined || redoSelectionHint !== undefined) {
    return {
      ok: false,
      message: "Invalid command outcome: domain errors cannot include output or selection hints",
    };
  }

  const isolatedError = cloneAndFreezeJsonValue(domainError);
  if (!isolatedError.ok) {
    return {
      ok: false,
      message: invalidJsonValueMessage("output", isolatedError.error),
    };
  }
  const error = isolatedError.value;
  if (typeof error !== "object" || error === null || Array.isArray(error)) {
    return { ok: false, message: "Invalid command domain error: expected an object" };
  }
  const errorObject = error as { readonly [key: string]: AnyReadonlyJsonValue };
  const keys = Object.keys(errorObject);
  if (
    keys.length !== 3 ||
    !keys.includes("code") ||
    !keys.includes("message") ||
    !keys.includes("details")
  ) {
    return {
      ok: false,
      message: "Invalid command domain error: expected only code, message and details",
    };
  }
  const code = errorObject.code;
  const message = errorObject.message;
  const details = errorObject.details;
  if (typeof code !== "string" || code.trim().length === 0) {
    return { ok: false, message: "Invalid command domain error code" };
  }
  if (typeof message !== "string" || message.trim().length === 0) {
    return { ok: false, message: "Invalid command domain error message" };
  }
  if (typeof details !== "object" || details === null || Array.isArray(details)) {
    return { ok: false, message: "Invalid command domain error details" };
  }
  return { ok: true, value: errorObject as unknown as DocumentCommandDomainError };
}

function prepareCommandOutcome(outcome: unknown): CommandOutcomePreparationResult {
  if (typeof outcome !== "object" || outcome === null || Array.isArray(outcome)) {
    return { ok: false, message: "Command executor returned an invalid outcome" };
  }

  let prototype: object | null;
  let output: unknown;
  let selectionHint: unknown;
  let redoSelectionHint: unknown;
  try {
    prototype = Object.getPrototypeOf(outcome) as object | null;
    output = Reflect.get(outcome, "output");
    selectionHint = Reflect.get(outcome, "selectionHint");
    redoSelectionHint = Reflect.get(outcome, "redoSelectionHint");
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
  const preparedRedoHint = prepareSelectionHint(redoSelectionHint);
  if (!preparedRedoHint.ok) return preparedRedoHint;

  return {
    ok: true,
    value: {
      ...(frozenOutput === undefined ? {} : { output: frozenOutput }),
      ...preparedHint.value,
      ...(preparedRedoHint.value.selectionHint
        ? { redoSelectionHint: preparedRedoHint.value.selectionHint }
        : {}),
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

  execute<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
    options: CommandManagerExecuteOptions = {},
  ): DocumentCommandExecutionResult<TOutput> {
    if (this.#mutationPhase !== "idle") {
      return commandFailure("reentrant", "CommandManager mutation is already in progress");
    }
    const resolved = resolveIssuedDocumentCommand(command);
    if (!resolved) {
      return commandFailure("invalid-command", "Command was not issued by editor-core");
    }
    const preparedHistory = prepareHistoryMetadata(options);
    if (!preparedHistory.ok) {
      return commandFailure("invalid-command", preparedHistory.message);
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

      const preparedDomainError = prepareCommandDomainError(outcome);
      if (!preparedDomainError.ok) {
        return commandFailure("execution-error", preparedDomainError.message);
      }
      if (preparedDomainError.value) {
        return commandFailure(
          "execution-error",
          preparedDomainError.value.message,
          preparedDomainError.value,
        );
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

      let committedAt: number;
      try {
        committedAt = this.#now();
      } catch {
        return commandFailure("execution-error", "Command clock failed");
      }
      if (!Number.isFinite(committedAt)) {
        return commandFailure("execution-error", "Command clock returned a non-finite timestamp");
      }

      const nextRevision = this.#documentRevision + 1;
      let nextDocument: CommittedEditorDocument;
      try {
        nextDocument = commitEditorDocument(candidate);
      } catch {
        return commandFailure("execution-error", "Could not prepare command snapshot");
      }
      const nextSnapshot = createCommandManagerSnapshot(nextDocument, nextRevision, true, false);
      const result = changedCommandResult<TOutput>(preparedOutcome.value);
      const event = commandChangeEvent("execute", command.type, nextRevision, nextDocument);

      try {
        this.#history.appendOrMerge({
          before: this.#currentDocument,
          after: nextDocument,
          commandType: command.type,
          merge: command.merge,
          history: preparedHistory.history,
          selectionHint: preparedOutcome.value.redoSelectionHint,
          committedAt,
          forceNewChain: this.#pendingMergeBreak,
        });
      } catch {
        return commandFailure("execution-error", "Could not record command history");
      }

      // All potentially failing preparation is complete before this state replacement.
      this.#currentDocument = nextDocument;
      this.#documentRevision = nextRevision;
      this.#snapshotCache = nextSnapshot;
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("execute", event);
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

  getResolvedHistoryTargets(): ResolvedHistoryTargets {
    return this.#history.getResolvedTargets();
  }

  undoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult {
    if (!areResolvedHistoryTargetsEqual(this.#history.getResolvedTargets().undoTarget, target)) {
      return navigationNoOp();
    }
    return target.kind === "batch" ? this.undoBatch(target.id) : this.#navigate("undo");
  }

  redoResolved(target: ResolvedHistoryTarget): CommandManagerNavigationResult {
    if (!areResolvedHistoryTargetsEqual(this.#history.getResolvedTargets().redoTarget, target)) {
      return navigationNoOp();
    }
    return target.kind === "batch" ? this.#redoBatch(target.id) : this.#navigate("redo");
  }

  canUndoBatch(batchId: string): boolean {
    return this.#history.countUndoBatch(batchId) > 0;
  }

  undoBatch(batchId: string): CommandManagerNavigationResult {
    if (this.#mutationPhase !== "idle") {
      return navigationFailure("CommandManager mutation is already in progress");
    }

    const undoCount = this.#history.countUndoBatch(batchId);
    if (undoCount === 0) return navigationNoOp();

    for (let index = 0; index < undoCount; index += 1) {
      const result = this.#navigate("undo");
      if (result.status !== "changed") {
        throw new Error("Command history changed during batch undo");
      }
    }
    return navigationChanged();
  }

  rollbackLatestBatchEntry(batchId: string): CommandManagerNavigationResult {
    if (this.#mutationPhase !== "idle") {
      return navigationFailure("CommandManager mutation is already in progress");
    }

    this.#mutationPhase = "preparing";
    try {
      const candidate = this.#history.discardLatestBatchEntry(batchId);
      if (!candidate) return navigationNoOp();
      const nextRevision = this.#documentRevision + 1;
      const event = commandChangeEvent(
        "undo",
        candidate.commandType,
        nextRevision,
        candidate.document,
      );
      this.#currentDocument = candidate.document;
      this.#documentRevision = nextRevision;
      this.#snapshotCache = createCommandManagerSnapshot(
        candidate.document,
        nextRevision,
        this.#history.canUndo,
        this.#history.canRedo,
      );
      this.#mutationPhase = "dispatching";
      this.#dispatchListeners("undo", event);
      return navigationChanged();
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  #redoBatch(batchId: string): CommandManagerNavigationResult {
    if (this.#mutationPhase !== "idle") {
      return navigationFailure("CommandManager mutation is already in progress");
    }

    const redoCount = this.#history.countRedoBatch(batchId);
    if (redoCount === 0) return navigationNoOp();

    let selectionHint: DocumentCommandSelectionHint | undefined;
    for (let index = 0; index < redoCount; index += 1) {
      const result = this.#navigate("redo");
      if (result.status !== "changed") {
        throw new Error("Command history changed during batch redo");
      }
      selectionHint = readNavigationSelectionHint(result);
    }
    return navigationChanged(selectionHint);
  }

  #navigate(operation: "undo" | "redo"): CommandManagerNavigationResult {
    if (this.#mutationPhase !== "idle") {
      return navigationFailure("CommandManager mutation is already in progress");
    }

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
      return navigationChanged(operation === "redo" ? candidate.selectionHint : undefined);
    } finally {
      this.#pendingMergeBreak = false;
      this.#mutationPhase = "idle";
    }
  }

  breakMerge(): void {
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
