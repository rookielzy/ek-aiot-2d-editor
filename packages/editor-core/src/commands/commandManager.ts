import type { EditorDocument } from "../types/schema";
import { isIssuedDocumentCommand, resolveIssuedDocumentCommand } from "./commandIssuer";
import { CommandHistoryLedger } from "./history";
import {
  areEditorDocumentsEqual,
  cloneAndFreezeJsonValue,
  cloneEditorDocument,
  createReadonlyEditorDocumentSnapshot,
  normalizeEditorDocument,
  validateEditorDocument,
} from "./documentValue";
import type {
  AnyReadonlyJsonValue,
  DocumentChangeEvent,
  DocumentCommand,
  DocumentCommandExecutionResult,
  DocumentCommandFailureReason,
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

export interface CommandManagerResetOptions {
  readonly lifecycleType: DocumentLifecycleType;
  readonly reason: string;
}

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
  return validated.value;
}

interface PreparedCommandOutcome {
  readonly output?: AnyReadonlyJsonValue;
  readonly selectionHint?: DocumentCommandSelectionHint;
}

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

function navigationNoOp(): CommandManagerNavigationResult {
  return Object.freeze({ status: "no-op" as const });
}

function navigationChanged(): CommandManagerNavigationResult {
  return Object.freeze({ status: "changed" as const });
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
  #isMutating = false;
  #documentRevision = 0;
  #currentDocument: EditorDocument;
  #frozenDocumentCache: ReadonlyEditorDocument;
  #snapshotCache: CommandManagerSnapshot;

  constructor(initialDocument: EditorDocument, options: CommandManagerOptions = {}) {
    this.#now = options.now ?? Date.now;
    this.#currentDocument = prepareInitialDocument(initialDocument);
    this.#frozenDocumentCache = createReadonlyEditorDocumentSnapshot(this.#currentDocument);
    this.#snapshotCache = Object.freeze({
      document: this.#frozenDocumentCache,
      documentRevision: this.#documentRevision,
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo,
    });
  }

  getSnapshot(): CommandManagerSnapshot {
    return this.#snapshotCache;
  }

  execute<TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
  ): DocumentCommandExecutionResult<TOutput> {
    if (this.#isMutating) {
      return commandFailure("reentrant", "CommandManager mutation is already in progress");
    }
    if (!isIssuedDocumentCommand(command)) {
      return commandFailure("invalid-command", "Command was not issued by editor-core");
    }

    const resolved = resolveIssuedDocumentCommand(command);
    if (!resolved) {
      return commandFailure("invalid-command", "Command was not issued by editor-core");
    }

    this.#isMutating = true;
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
      const candidate = validated.value;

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
      let nextFrozenDocument: ReadonlyEditorDocument;
      try {
        nextFrozenDocument = createReadonlyEditorDocumentSnapshot(candidate);
      } catch {
        return commandFailure("execution-error", "Could not prepare command snapshot");
      }
      const nextSnapshot = Object.freeze({
        document: nextFrozenDocument,
        documentRevision: nextRevision,
        canUndo: true,
        canRedo: false,
      });
      const result = changedCommandResult<TOutput>(preparedOutcome.value);

      try {
        this.#history.appendOrMerge({
          before: this.#currentDocument,
          after: candidate,
          commandType: command.type,
          merge: command.merge,
          committedAt,
        });
      } catch {
        return commandFailure("execution-error", "Could not record command history");
      }

      // All potentially failing preparation is complete before this state replacement.
      this.#currentDocument = candidate;
      this.#documentRevision = nextRevision;
      this.#frozenDocumentCache = nextFrozenDocument;
      this.#snapshotCache = nextSnapshot;
      return result;
    } finally {
      this.#isMutating = false;
    }
  }

  undo(): CommandManagerNavigationResult {
    if (this.#isMutating) {
      return navigationFailure("CommandManager mutation is already in progress");
    }

    const candidate = this.#history.peekUndo();
    if (!candidate) return navigationNoOp();

    this.#isMutating = true;
    try {
      const nextRevision = this.#documentRevision + 1;
      const nextFrozenDocument = createReadonlyEditorDocumentSnapshot(candidate.document);

      if (!this.#history.commitUndo()) {
        throw new Error("Command history changed during undo");
      }

      this.#currentDocument = candidate.document;
      this.#documentRevision = nextRevision;
      this.#frozenDocumentCache = nextFrozenDocument;
      this.#snapshotCache = Object.freeze({
        document: nextFrozenDocument,
        documentRevision: nextRevision,
        canUndo: this.#history.canUndo,
        canRedo: this.#history.canRedo,
      });
      return navigationChanged();
    } finally {
      this.#isMutating = false;
    }
  }

  redo(): CommandManagerNavigationResult {
    if (this.#isMutating) {
      return navigationFailure("CommandManager mutation is already in progress");
    }

    const candidate = this.#history.peekRedo();
    if (!candidate) return navigationNoOp();

    this.#isMutating = true;
    try {
      const nextRevision = this.#documentRevision + 1;
      const nextFrozenDocument = createReadonlyEditorDocumentSnapshot(candidate.document);

      if (!this.#history.commitRedo()) {
        throw new Error("Command history changed during redo");
      }

      this.#currentDocument = candidate.document;
      this.#documentRevision = nextRevision;
      this.#frozenDocumentCache = nextFrozenDocument;
      this.#snapshotCache = Object.freeze({
        document: nextFrozenDocument,
        documentRevision: nextRevision,
        canUndo: this.#history.canUndo,
        canRedo: this.#history.canRedo,
      });
      return navigationChanged();
    } finally {
      this.#isMutating = false;
    }
  }

  breakMerge(): void {
    this.#history.breakMerge();
  }
}
