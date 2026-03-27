import { EditorTool, type EditorTool as EditorToolValue } from "../../../types/interaction";
import type { EditorStore } from "../../editor.store";

export function setSelectedNodeIds(this: EditorStore, ids: string[]): void {
  const existingIds = new Set<string>();
  for (const node of this.nodes) existingIds.add(node.id);

  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    if (!existingIds.has(id)) continue;
    seen.add(id);
    next.push(id);
  }

  this.selectedNodeIds = next;
}

export function clearSelection(this: EditorStore): void {
  if (this.selectedNodeIds.length === 0) return;
  this.selectedNodeIds = [];
}

export function setActiveTool(this: EditorStore, tool: EditorToolValue): void {
  if (tool === this.activeTool) return;
  this.activeTool = tool;
  if (tool === EditorTool.DRAW_PIPE) this.selectedNodeIds = [];
}
