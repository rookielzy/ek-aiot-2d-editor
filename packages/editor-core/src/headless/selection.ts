import type { ReadonlyEditorDocument } from "../commands/types";
import { EditorTool, type EditorTool as EditorToolValue } from "../types/interaction";

import {
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./sessionInternals";

function selectedNodeIdsEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function normalizeSelectedNodeIds(
  document: Pick<ReadonlyEditorDocument, "nodes">,
  ids: readonly string[],
): string[] {
  if (ids.length === 0) return [];

  const existingIds = new Set<string>();
  for (const node of document.nodes) existingIds.add(node.id);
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
): boolean {
  const next = normalizeSelectedNodeIds(document, ids);

  if (selectedNodeIdsEqual(state.selectedNodeIds, next)) {
    return false;
  }

  Object.freeze(next);
  state.selectedNodeIds = next;
  invalidateHeadlessSessionSnapshot(state);
  return true;
}

export function clearSelection(state: HeadlessSessionMutableState): boolean {
  if (state.selectedNodeIds.length === 0) return false;
  state.selectedNodeIds = Object.freeze([]);
  invalidateHeadlessSessionSnapshot(state);
  return true;
}

export function setActiveTool(state: HeadlessSessionMutableState, tool: EditorToolValue): boolean {
  if (
    tool !== EditorTool.SELECT &&
    tool !== EditorTool.DRAW_PIPE &&
    tool !== EditorTool.EDIT_PIPE &&
    tool !== EditorTool.CONNECT_TOPOLOGY
  ) {
    return false;
  }
  if (tool === state.activeTool) return false;

  state.activeTool = tool;
  if (tool === EditorTool.DRAW_PIPE || tool === EditorTool.CONNECT_TOPOLOGY) {
    state.selectedNodeIds = Object.freeze([]);
  }
  invalidateHeadlessSessionSnapshot(state);
  return true;
}
