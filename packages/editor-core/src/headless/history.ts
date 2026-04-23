import type { HeadlessDocumentWritableState } from "./document";
import { applyHeadlessDocument, exportHeadlessDocument } from "./document";

export const HISTORY_MAX = 50;
export const MERGE_WINDOW_MS = 800;

export interface HeadlessHistoryState {
  past: import("../types/schema").EditorDocument[];
  future: import("../types/schema").EditorDocument[];
  lastMergeKey: string | null;
  lastRecordedAt: number;
}

export interface HeadlessHistoryStateContainer extends HeadlessDocumentWritableState {
  history: HeadlessHistoryState;
}

export function createDefaultHistoryState(): HeadlessHistoryState {
  return {
    past: [],
    future: [],
    lastMergeKey: null,
    lastRecordedAt: 0,
  };
}

export function resetHistoryMergeMeta(state: { history: HeadlessHistoryState }): void {
  state.history.lastMergeKey = null;
  state.history.lastRecordedAt = 0;
}

export function captureHistoryCheckpoint(
  state: HeadlessHistoryStateContainer,
  params: { mergeKey: string | null },
): void {
  const mergeKey =
    typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
  const now = Date.now();
  const shouldMerge =
    mergeKey !== null &&
    mergeKey === state.history.lastMergeKey &&
    now - state.history.lastRecordedAt <= MERGE_WINDOW_MS;

  if (!shouldMerge) {
    state.history.past.push(exportHeadlessDocument(state));
    if (state.history.past.length > HISTORY_MAX) state.history.past.shift();
    state.history.lastMergeKey = mergeKey;
  }

  state.history.lastRecordedAt = now;
  state.history.future = [];
}

export function checkpointHistory(
  state: HeadlessHistoryStateContainer,
  params: { mergeKey?: string | null } = {},
): void {
  const mergeKey =
    typeof params.mergeKey === "string" && params.mergeKey.length > 0 ? params.mergeKey : null;
  captureHistoryCheckpoint(state, { mergeKey });
}

export function clearHistory(state: { history: HeadlessHistoryState }): void {
  state.history = createDefaultHistoryState();
}

export function undoHistory(state: HeadlessHistoryStateContainer): void {
  if (state.history.past.length === 0) return;
  const previous = state.history.past.pop();
  if (!previous) return;

  const current = exportHeadlessDocument(state);
  state.history.future.push(current);
  applyHeadlessDocument(state, previous);
  resetHistoryMergeMeta(state);
}

export function redoHistory(state: HeadlessHistoryStateContainer): void {
  if (state.history.future.length === 0) return;
  const next = state.history.future.pop();
  if (!next) return;

  const current = exportHeadlessDocument(state);
  state.history.past.push(current);
  if (state.history.past.length > HISTORY_MAX) state.history.past.shift();
  applyHeadlessDocument(state, next);
  resetHistoryMergeMeta(state);
}
