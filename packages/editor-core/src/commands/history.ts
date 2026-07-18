import type { EditorDocument } from "../types/schema";
import { cloneEditorDocument } from "./documentValue";
import type { DocumentCommandMergeDescriptor } from "./types";

export const HISTORY_LIMIT = 50;
export const HISTORY_MERGE_WINDOW_MS = 800;

interface CommandHistoryEntry {
  readonly before: EditorDocument;
  after: EditorDocument;
  readonly commandType: string;
  readonly merge?: DocumentCommandMergeDescriptor;
  committedAt: number;
}

interface CommandHistoryAppendInput {
  readonly before: EditorDocument;
  readonly after: EditorDocument;
  readonly commandType: string;
  readonly merge?: DocumentCommandMergeDescriptor;
  readonly committedAt: number;
  readonly forceNewChain?: boolean;
}

interface CommandHistoryNavigationCandidate {
  readonly document: EditorDocument;
  readonly commandType: string;
}

function copyMergeDescriptor(
  merge: DocumentCommandMergeDescriptor | undefined,
): DocumentCommandMergeDescriptor | undefined {
  if (!merge) return undefined;
  return { group: merge.group, targetKey: merge.targetKey };
}

function hasMatchingMergeIdentity(
  entry: CommandHistoryEntry,
  input: CommandHistoryAppendInput,
): boolean {
  if (!entry.merge || !input.merge) return false;
  if (entry.commandType !== input.commandType) return false;
  if (entry.merge.group !== input.merge.group) return false;
  if (entry.merge.targetKey !== input.merge.targetKey) return false;

  const elapsed = input.committedAt - entry.committedAt;
  return elapsed >= 0 && elapsed <= HISTORY_MERGE_WINDOW_MS;
}

/** Package-private history storage. Public consumers only observe Manager capabilities. */
export class CommandHistoryLedger {
  readonly #past: CommandHistoryEntry[] = [];
  readonly #future: CommandHistoryEntry[] = [];
  #mergeAnchor: CommandHistoryEntry | null = null;

  get canUndo(): boolean {
    return this.#past.length > 0;
  }

  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  appendOrMerge(input: CommandHistoryAppendInput): "appended" | "merged" {
    if (!Number.isFinite(input.committedAt)) {
      throw new TypeError("History committedAt must be a finite number");
    }

    const anchor = this.#mergeAnchor;
    const shouldMerge =
      input.forceNewChain !== true && anchor !== null && hasMatchingMergeIdentity(anchor, input);

    if (shouldMerge) {
      const isolatedAfter = cloneEditorDocument(input.after);
      this.#future.length = 0;
      anchor.after = isolatedAfter;
      anchor.committedAt = input.committedAt;
      return "merged";
    }

    const isolatedBefore = cloneEditorDocument(input.before);
    const isolatedAfter = cloneEditorDocument(input.after);
    const merge = copyMergeDescriptor(input.merge);
    const entry: CommandHistoryEntry = {
      before: isolatedBefore,
      after: isolatedAfter,
      commandType: input.commandType,
      committedAt: input.committedAt,
      ...(merge ? { merge } : {}),
    };

    this.#future.length = 0;
    this.#past.push(entry);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#mergeAnchor = merge ? entry : null;
    return "appended";
  }

  peekUndo(): CommandHistoryNavigationCandidate | null {
    const entry = this.#past[this.#past.length - 1];
    if (!entry) return null;
    return {
      document: cloneEditorDocument(entry.before),
      commandType: entry.commandType,
    };
  }

  commitUndo(): boolean {
    const entry = this.#past.pop();
    if (!entry) return false;
    this.#future.push(entry);
    this.breakMerge();
    return true;
  }

  peekRedo(): CommandHistoryNavigationCandidate | null {
    const entry = this.#future[this.#future.length - 1];
    if (!entry) return null;
    return {
      document: cloneEditorDocument(entry.after),
      commandType: entry.commandType,
    };
  }

  commitRedo(): boolean {
    const entry = this.#future.pop();
    if (!entry) return false;
    this.#past.push(entry);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.breakMerge();
    return true;
  }

  clear(): void {
    this.#past.length = 0;
    this.#future.length = 0;
    this.breakMerge();
  }

  breakMerge(): void {
    this.#mergeAnchor = null;
  }
}
