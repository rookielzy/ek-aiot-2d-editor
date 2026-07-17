import type { EditorDocument } from "../types/schema";
import { CommandHistoryLedger } from "./history";
import {
  createReadonlyEditorDocumentSnapshot,
  normalizeEditorDocument,
  validateEditorDocument,
} from "./documentValue";
import type { DocumentChangeEvent, DocumentLifecycleType, ReadonlyEditorDocument } from "./types";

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

export class CommandManager {
  readonly #history = new CommandHistoryLedger();
  #documentRevision = 0;
  #currentDocument: EditorDocument;
  #frozenDocumentCache: ReadonlyEditorDocument;
  #snapshotCache: CommandManagerSnapshot;

  constructor(initialDocument: EditorDocument, options: CommandManagerOptions = {}) {
    void options;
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
}
