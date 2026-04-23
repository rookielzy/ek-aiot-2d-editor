import { EditorTool, type EditorTool as EditorToolValue } from "../types/interaction";
import type { NodeInstance } from "../types/schema";

export interface HeadlessSelectionState {
  nodes: NodeInstance[];
  selectedNodeIds: string[];
  activeTool: EditorToolValue;
}

export function setSelectedNodeIds(state: HeadlessSelectionState, ids: string[]): void {
  const existingIds = new Set<string>();
  for (const node of state.nodes) existingIds.add(node.id);

  const seen = new Set<string>();
  const next: string[] = [];

  for (const id of ids) {
    if (seen.has(id)) continue;
    if (!existingIds.has(id)) continue;
    seen.add(id);
    next.push(id);
  }

  state.selectedNodeIds = next;
}

export function clearSelection(state: { selectedNodeIds: string[] }): void {
  if (state.selectedNodeIds.length === 0) return;
  state.selectedNodeIds = [];
}

export function setActiveTool(state: HeadlessSelectionState, tool: EditorToolValue): void {
  if (tool === state.activeTool) return;
  state.activeTool = tool;
  if (tool === EditorTool.DRAW_PIPE) state.selectedNodeIds = [];
}
