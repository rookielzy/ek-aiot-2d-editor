import type { CommittedEditorDocument } from "./documentValue";
import type {
  DocumentCommandHistoryMetadata,
  DocumentCommandMergeDescriptor,
  DocumentCommandSelectionHint,
} from "./types";

export const HISTORY_LIMIT = 50;
export const HISTORY_MERGE_WINDOW_MS = 800;

interface CommandHistoryEntry {
  readonly id: string;
  readonly before: CommittedEditorDocument;
  after: CommittedEditorDocument;
  readonly commandType: string;
  readonly merge?: DocumentCommandMergeDescriptor;
  readonly history?: DocumentCommandHistoryMetadata;
  readonly startsBatch?: boolean;
  selectionHint?: DocumentCommandSelectionHint;
  committedAt: number;
}

interface CommandHistoryAppendInput {
  readonly before: CommittedEditorDocument;
  readonly after: CommittedEditorDocument;
  readonly commandType: string;
  readonly merge?: DocumentCommandMergeDescriptor;
  readonly history?: DocumentCommandHistoryMetadata;
  readonly selectionHint?: DocumentCommandSelectionHint;
  readonly committedAt: number;
  readonly forceNewChain?: boolean;
}

interface CommandHistoryNavigationCandidate {
  readonly document: CommittedEditorDocument;
  readonly commandType: string;
  readonly selectionHint?: DocumentCommandSelectionHint;
}

export interface ResolvedHistoryTarget {
  readonly kind: "entry" | "batch";
  readonly id: string;
  readonly commandType: string;
}

export interface ResolvedHistoryTargets {
  readonly undoTarget: ResolvedHistoryTarget | null;
  readonly redoTarget: ResolvedHistoryTarget | null;
}

export function areResolvedHistoryTargetsEqual(
  first: ResolvedHistoryTarget | null,
  second: ResolvedHistoryTarget,
): boolean {
  return (
    first?.kind === second.kind &&
    first.id === second.id &&
    first.commandType === second.commandType
  );
}

function copyMergeDescriptor(
  merge: DocumentCommandMergeDescriptor | undefined,
): DocumentCommandMergeDescriptor | undefined {
  if (!merge) return undefined;
  return { group: merge.group, targetKey: merge.targetKey };
}

function copyHistoryMetadata(
  history: DocumentCommandHistoryMetadata | undefined,
): DocumentCommandHistoryMetadata | undefined {
  if (!history) return undefined;
  return { batchId: history.batchId, source: history.source };
}

function hasMatchingHistoryMetadata(
  entry: CommandHistoryEntry,
  input: CommandHistoryAppendInput,
): boolean {
  if (!entry.history && !input.history) return true;
  if (!entry.history || !input.history) return false;
  return (
    entry.history.batchId === input.history.batchId && entry.history.source === input.history.source
  );
}

function hasMatchingMergeIdentity(
  entry: CommandHistoryEntry,
  input: CommandHistoryAppendInput,
): boolean {
  if (!entry.merge || !input.merge) return false;
  if (entry.commandType !== input.commandType) return false;
  if (entry.merge.group !== input.merge.group) return false;
  if (entry.merge.targetKey !== input.merge.targetKey) return false;
  if (!hasMatchingHistoryMetadata(entry, input)) return false;

  const elapsed = input.committedAt - entry.committedAt;
  return elapsed >= 0 && elapsed <= HISTORY_MERGE_WINDOW_MS;
}

/** Package-private history storage. Public consumers only observe Manager capabilities. */
export class CommandHistoryLedger {
  readonly #past: CommandHistoryEntry[] = [];
  readonly #future: CommandHistoryEntry[] = [];
  #mergeAnchor: CommandHistoryEntry | null = null;
  #nextEntryId = 1;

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
      this.#future.length = 0;
      anchor.after = input.after;
      anchor.selectionHint = input.selectionHint;
      anchor.committedAt = input.committedAt;
      return "merged";
    }

    const merge = copyMergeDescriptor(input.merge);
    const history = copyHistoryMetadata(input.history);
    const previousEntry = this.#past[this.#past.length - 1];
    const startsBatch =
      history !== undefined && previousEntry?.history?.batchId !== history.batchId;
    const entry: CommandHistoryEntry = {
      id: `history-${String(this.#nextEntryId)}`,
      before: input.before,
      after: input.after,
      commandType: input.commandType,
      committedAt: input.committedAt,
      ...(merge ? { merge } : {}),
      ...(history ? { history } : {}),
      ...(input.selectionHint ? { selectionHint: input.selectionHint } : {}),
      ...(startsBatch ? { startsBatch: true } : {}),
    };
    this.#nextEntryId += 1;

    this.#future.length = 0;
    this.#past.push(entry);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#mergeAnchor = merge ? entry : null;
    return "appended";
  }

  countUndoBatch(batchId: string): number {
    if (this.#future.length > 0) return 0;

    let count = 0;
    for (let index = this.#past.length - 1; index >= 0; index -= 1) {
      if (this.#past[index]?.history?.batchId !== batchId) break;
      count += 1;
    }
    const firstBatchEntry = this.#past[this.#past.length - count];
    return firstBatchEntry?.startsBatch === true ? count : 0;
  }

  countRedoBatch(batchId: string): number {
    const firstRedoEntry = this.#future[this.#future.length - 1];
    if (firstRedoEntry?.history?.batchId !== batchId || firstRedoEntry.startsBatch !== true) {
      return 0;
    }

    let count = 0;
    for (let index = this.#future.length - 1; index >= 0; index -= 1) {
      if (this.#future[index]?.history?.batchId !== batchId) break;
      count += 1;
    }
    return count;
  }

  getResolvedTargets(): ResolvedHistoryTargets {
    return Object.freeze({
      undoTarget: this.#resolveTarget("undo"),
      redoTarget: this.#resolveTarget("redo"),
    });
  }

  #resolveTarget(operation: "undo" | "redo"): ResolvedHistoryTarget | null {
    const entries = operation === "undo" ? this.#past : this.#future;
    const entry = entries[entries.length - 1];
    if (!entry) return null;

    const batchId = entry.history?.batchId;
    const isCompleteBatch =
      batchId !== undefined &&
      (operation === "undo" ? this.countUndoBatch(batchId) > 0 : this.countRedoBatch(batchId) > 0);
    return Object.freeze({
      kind: isCompleteBatch ? "batch" : "entry",
      id: isCompleteBatch ? batchId : entry.id,
      commandType: entry.commandType,
    });
  }

  peekUndo(): CommandHistoryNavigationCandidate | null {
    const entry = this.#past[this.#past.length - 1];
    if (!entry) return null;
    return {
      document: entry.before,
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

  discardLatestBatchEntry(batchId: string): CommandHistoryNavigationCandidate | null {
    if (this.#future.length > 0) return null;
    const entry = this.#past[this.#past.length - 1];
    if (entry?.history?.batchId !== batchId) return null;
    this.#past.pop();
    this.breakMerge();
    return { document: entry.before, commandType: entry.commandType };
  }

  peekRedo(): CommandHistoryNavigationCandidate | null {
    const entry = this.#future[this.#future.length - 1];
    if (!entry) return null;
    return {
      document: entry.after,
      commandType: entry.commandType,
      ...(entry.selectionHint ? { selectionHint: entry.selectionHint } : {}),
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
