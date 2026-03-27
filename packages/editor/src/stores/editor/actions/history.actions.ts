import type { EditorStore } from "../../editor.store";

import { HISTORY_MAX, MERGE_WINDOW_MS } from "../constants";
import { createDefaultHistory } from "../factories";

export function resetHistoryMergeMeta(this: EditorStore): void {
  this.history.lastMergeKey = null;
  this.history.lastRecordedAt = 0;
}

export function captureHistoryCheckpoint(
  this: EditorStore,
  params: { mergeKey: string | null },
): void {
  const mergeKey =
    typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
  const now = Date.now();
  const shouldMerge =
    mergeKey !== null &&
    mergeKey === this.history.lastMergeKey &&
    now - this.history.lastRecordedAt <= MERGE_WINDOW_MS;

  if (!shouldMerge) {
    this.history.past.push(this.exportDocument());
    if (this.history.past.length > HISTORY_MAX) this.history.past.shift();
    this.history.lastMergeKey = mergeKey;
  }

  this.history.lastRecordedAt = now;
  this.history.future = [];
}

export function checkpointHistory(
  this: EditorStore,
  params: { mergeKey?: string | null } = {},
): void {
  const mergeKey =
    typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
  this.captureHistoryCheckpoint({ mergeKey });
}

export function clearHistory(this: EditorStore): void {
  this.history = createDefaultHistory();
}

export function undo(this: EditorStore): void {
  if (this.history.past.length === 0) return;
  const prev = this.history.past.pop();
  if (!prev) return;

  const current = this.exportDocument();
  this.history.future.push(current);
  this.applyDocument(prev);
  this.resetHistoryMergeMeta();
}

export function redo(this: EditorStore): void {
  if (this.history.future.length === 0) return;
  const next = this.history.future.pop();
  if (!next) return;

  const current = this.exportDocument();
  this.history.past.push(current);
  if (this.history.past.length > HISTORY_MAX) this.history.past.shift();
  this.applyDocument(next);
  this.resetHistoryMergeMeta();
}
