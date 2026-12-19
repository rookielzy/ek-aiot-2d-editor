import { designRect } from "./motionLayer";
import Konva from "konva";

import type { NodeInstance } from "../../types/schema";

import type { NodeRenderRef, Rect } from "../types";
import type { SnapReferenceRect } from "../snapping";

import { isValidRect } from "./helpers";

export interface PipeAnchorReferenceHandle {
  buildPipeAnchorReferenceRects: (params?: { excludeNodeIds?: Set<string> }) => SnapReferenceRect[];
}

export function createPipeAnchorReference(params: {
  worldGroup: Konva.Group;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
}): PipeAnchorReferenceHandle {
  function getPrimaryShapeRect(render: NodeRenderRef): Rect | null {
    const rect = designRect(render.primaryShape, params.worldGroup);
    return isValidRect(rect) ? rect : null;
  }

  function buildPipeAnchorReferenceRects(options?: {
    excludeNodeIds?: Set<string>;
  }): SnapReferenceRect[] {
    const exclude = options?.excludeNodeIds ?? new Set<string>();
    const refs: SnapReferenceRect[] = [];

    for (const [id, render] of params.nodeIdToRender) {
      if (exclude.has(id)) continue;

      const model = params.nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;
      if (model.type === "pipe_path") continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      refs.push({ id, rect });
    }

    return refs;
  }

  return { buildPipeAnchorReferenceRects };
}
