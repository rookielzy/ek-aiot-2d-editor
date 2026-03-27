import type { DataBindingItem, NodeInstance } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { cloneNodeInstance } from "../clone";
import { PASTE_OFFSET_STEP } from "../constants";

export function copySelectedNodes(this: EditorStore): void {
  if (this.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const picked = this.nodes
    .map((node, index) => ({ node, index }))
    .filter((item) => selectedIds.has(item.node.id))
    .sort((a, b) => {
      const zA = Number.isFinite(a.node.visual.zIndex) ? a.node.visual.zIndex : 0;
      const zB = Number.isFinite(b.node.visual.zIndex) ? b.node.visual.zIndex : 0;
      const zDiff = zA - zB;
      if (zDiff !== 0) return zDiff;
      return a.index - b.index;
    })
    .map((item) => cloneNodeInstance(item.node));

  if (picked.length === 0) return;

  this.clipboard.nodes = picked;
  this.clipboard.pasteCount = 0;
}

export function pasteClipboard(this: EditorStore): string[] {
  if (this.clipboard.nodes.length === 0) return [];

  const delta = PASTE_OFFSET_STEP * (this.clipboard.pasteCount + 1);
  const maxZIndex = this.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );

  const nextNodes: NodeInstance[] = [];
  const nextIds: string[] = [];

  for (const sourceNode of this.clipboard.nodes) {
    const cloned = cloneNodeInstance(sourceNode);
    const id = crypto.randomUUID();
    nextIds.push(id);

    const nextBindings: DataBindingItem[] = cloned.businessData.dataBindings.map((binding) => ({
      ...binding,
      id: crypto.randomUUID(),
    }));

    nextNodes.push({
      ...cloned,
      id,
      visual: {
        ...cloned.visual,
        x: cloned.visual.x + delta,
        y: cloned.visual.y + delta,
        zIndex: maxZIndex + nextNodes.length + 1,
      },
      businessData: {
        ...cloned.businessData,
        dataBindings: nextBindings,
      },
    });
  }

  if (nextNodes.length === 0) return [];

  this.checkpointHistory();
  this.nodes.push(...nextNodes);
  this.setSelectedNodeIds(nextIds);
  this.clipboard.pasteCount += 1;
  return nextIds;
}

export function deleteSelectedNodes(this: EditorStore): void {
  if (this.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const nextNodes = this.nodes.filter((node) => !selectedIds.has(node.id));
  if (nextNodes.length === this.nodes.length) return;

  this.checkpointHistory();
  this.nodes = nextNodes;
  this.clearSelection();
}
