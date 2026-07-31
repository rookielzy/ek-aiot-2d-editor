import Konva from "konva";

import type { NodeRenderRef } from "../types";
import type { AgentHighlightCandidate } from "./publicTypes";

export interface AgentHighlightsHandle {
  setHighlights(candidates: readonly AgentHighlightCandidate[]): void;
  refresh(): void;
  clear(): void;
}

export function createAgentHighlights(params: {
  group: Konva.Group;
  worldGroup: Konva.Group;
  worldLayer: Konva.Layer;
  nodeIdToRender: ReadonlyMap<string, NodeRenderRef>;
}): AgentHighlightsHandle {
  let candidates: readonly AgentHighlightCandidate[] = [];

  function refresh(): void {
    params.group.destroyChildren();
    for (const [index, candidate] of candidates.entries()) {
      const render = params.nodeIdToRender.get(candidate.targetId);
      if (!render?.group.visible()) continue;
      const bounds = render.group.getClientRect({
        relativeTo: params.worldGroup,
        skipShadow: true,
      });
      const color = "#f59e0b";
      params.group.add(
        new Konva.Rect({
          x: bounds.x - 4,
          y: bounds.y - 4,
          width: bounds.width + 8,
          height: bounds.height + 8,
          listening: false,
          fillEnabled: false,
          stroke: color,
          strokeWidth: 2,
          strokeScaleEnabled: false,
          dash: [7, 4],
        }),
      );
      const badge = new Konva.Label({
        x: bounds.x - 4,
        y: bounds.y - 30,
        listening: false,
      });
      badge.add(
        new Konva.Tag({
          fill: color,
          cornerRadius: 3,
          pointerDirection: "down",
          pointerWidth: 8,
          pointerHeight: 5,
        }),
      );
      badge.add(
        new Konva.Text({
          text: String(index + 1),
          fill: "#111827",
          fontSize: 13,
          fontStyle: "bold",
          padding: 5,
        }),
      );
      params.group.add(badge);
    }
    params.worldLayer.batchDraw();
  }

  function setHighlights(nextCandidates: readonly AgentHighlightCandidate[]): void {
    candidates = nextCandidates.map((candidate) => ({ ...candidate }));
    refresh();
  }

  function clear(): void {
    candidates = [];
    params.group.destroyChildren();
    params.worldLayer.batchDraw();
  }

  return { setHighlights, refresh, clear };
}
