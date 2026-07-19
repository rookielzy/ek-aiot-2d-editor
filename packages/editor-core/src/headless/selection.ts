import type { ReadonlyEditorDocument } from "../commands/types";
import { EditorTool, type EditorTool as EditorToolValue } from "../types/interaction";
import type { NodeInstance } from "../types/schema";

import { invalidateHeadlessSessionSnapshot, type HeadlessSessionMutableState } from "./state";

export interface HeadlessSelectionState {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  activeTool: EditorToolValue;
}

type MutableSelectionValues = Pick<HeadlessSessionMutableState, "selectedNodeIds" | "activeTool">;

function selectedNodeIdsEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function normalizeSelectedNodeIds(
  document: Pick<ReadonlyEditorDocument, "nodes">,
  ids: readonly string[],
): string[] {
  const existingIds = new Set(document.nodes.map((node) => node.id));
  const seen = new Set<string>();
  const next: string[] = [];

  for (const id of ids) {
    if (typeof id !== "string" || seen.has(id) || !existingIds.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  return next;
}

export function setSelectedNodeIds(
  state: HeadlessSessionMutableState,
  document: Pick<ReadonlyEditorDocument, "nodes">,
  ids: readonly string[],
): boolean;
/** @deprecated Temporary package-private compatibility for legacy headless writers. */
export function setSelectedNodeIds(state: HeadlessSelectionState, ids: string[]): void;
export function setSelectedNodeIds(
  state: HeadlessSessionMutableState | HeadlessSelectionState,
  documentOrIds: Pick<ReadonlyEditorDocument, "nodes"> | readonly string[],
  ids?: readonly string[],
): boolean | void {
  const document = Array.isArray(documentOrIds)
    ? { nodes: (state as HeadlessSelectionState).nodes }
    : (documentOrIds as Pick<ReadonlyEditorDocument, "nodes">);
  const requestedIds = Array.isArray(documentOrIds) ? documentOrIds : (ids ?? []);
  const next = normalizeSelectedNodeIds(document, requestedIds);

  if (selectedNodeIdsEqual(state.selectedNodeIds, next)) {
    return Array.isArray(documentOrIds) ? undefined : false;
  }

  Object.freeze(next);
  state.selectedNodeIds = next;
  invalidateHeadlessSessionSnapshot(state as HeadlessSessionMutableState);
  return Array.isArray(documentOrIds) ? undefined : true;
}

export function clearSelection(state: MutableSelectionValues): boolean {
  if (state.selectedNodeIds.length === 0) return false;
  state.selectedNodeIds = Object.freeze([]);
  invalidateHeadlessSessionSnapshot(state as HeadlessSessionMutableState);
  return true;
}

export function setActiveTool(state: MutableSelectionValues, tool: EditorToolValue): boolean {
  if (
    tool !== EditorTool.SELECT &&
    tool !== EditorTool.DRAW_PIPE &&
    tool !== EditorTool.EDIT_PIPE
  ) {
    return false;
  }
  if (tool === state.activeTool) return false;

  state.activeTool = tool;
  if (tool === EditorTool.DRAW_PIPE) state.selectedNodeIds = Object.freeze([]);
  invalidateHeadlessSessionSnapshot(state as HeadlessSessionMutableState);
  return true;
}
