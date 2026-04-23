import Konva from "konva";

import type { SnapResult } from "../snapping";
import type { StageSize } from "../types";

export interface SnapGuidesHandle {
  hide: () => void;
  render: (snap: SnapResult) => void;
  sync: (snap: SnapResult) => void;
}

export function createSnapGuides(params: {
  uiLayer: Konva.Layer;
  verticalGuideLine: Konva.Line;
  horizontalGuideLine: Konva.Line;
  getStageSize: () => StageSize;
  worldToViewportX: (worldX: number) => number;
  worldToViewportY: (worldY: number) => number;
}): SnapGuidesHandle {
  function hide(): void {
    let changed = false;

    if (params.verticalGuideLine.visible()) {
      params.verticalGuideLine.visible(false);
      changed = true;
    }

    if (params.horizontalGuideLine.visible()) {
      params.horizontalGuideLine.visible(false);
      changed = true;
    }

    if (changed) params.uiLayer.batchDraw();
  }

  function render(snap: SnapResult): void {
    let changed = false;
    const stageSize = params.getStageSize();

    if (snap.matchX) {
      const x = params.worldToViewportX(snap.matchX.guide);
      params.verticalGuideLine.points([x, 0, x, stageSize.height]);
      params.verticalGuideLine.visible(true);
      changed = true;
    } else if (params.verticalGuideLine.visible()) {
      params.verticalGuideLine.visible(false);
      changed = true;
    }

    if (snap.matchY) {
      const y = params.worldToViewportY(snap.matchY.guide);
      params.horizontalGuideLine.points([0, y, stageSize.width, y]);
      params.horizontalGuideLine.visible(true);
      changed = true;
    } else if (params.horizontalGuideLine.visible()) {
      params.horizontalGuideLine.visible(false);
      changed = true;
    }

    if (changed) params.uiLayer.batchDraw();
  }

  function sync(snap: SnapResult): void {
    if (snap.matchX || snap.matchY) render(snap);
    else hide();
  }

  return { hide, render, sync };
}

