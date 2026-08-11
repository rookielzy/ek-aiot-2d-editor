import Konva from "konva";

import type { NodeInstance } from "../../../types/schema";

import type { NodeRenderRef, StageUiMessages, StageUiTheme } from "../types";

export interface NodeThemeHandle {
  refreshTextNodeFallbacks: () => void;
  refreshMissingMaterialWarnings: () => void;
  applyThemeToNodeHelperArtifacts: () => void;
}

export function createNodeTheme(params: {
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  getActiveTextEditNodeId: () => string | null;
  getTextContentFromNode: (node: NodeInstance) => string;
  getUiTheme: () => StageUiTheme;
  getUiMessages: () => StageUiMessages;
  transparentFill: string;
  worldLayer: Konva.Layer;
}): NodeThemeHandle {
  function refreshTextNodeFallbacks(): void {
    const activeNodeId = params.getActiveTextEditNodeId();
    let changed = false;

    for (const [nodeId, render] of params.nodeIdToRender) {
      if (nodeId === activeNodeId) continue;
      if (!(render.primaryShape instanceof Konva.Text)) continue;

      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      render.primaryShape.text(params.getTextContentFromNode(node));
      changed = true;
    }

    if (changed) params.worldLayer.batchDraw();
  }

  function refreshMissingMaterialWarnings(): void {
    let changed = false;
    const messages = params.getUiMessages();

    for (const [nodeId, render] of params.nodeIdToRender) {
      const warningText = render.materialWarningText;
      if (!(warningText instanceof Konva.Text)) continue;

      const node = params.nodeIdToNode.get(nodeId);
      if (!node) continue;

      warningText.text(
        `${messages.materialWarning.title}\n${messages.materialWarning.typePrefix}: ${node.type}`,
      );
      changed = true;
    }

    if (changed) params.worldLayer.batchDraw();
  }

  function applyThemeToNodeHelperArtifacts(): void {
    const theme = params.getUiTheme();

    for (const render of params.nodeIdToRender.values()) {
      render.selectionOutline.stroke(theme.accent);

      const placeholder = render.placeholderShape;
      if (
        placeholder instanceof Konva.Rect &&
        placeholder.fillEnabled() &&
        placeholder.fill() !== params.transparentFill
      ) {
        placeholder.fill(theme.placeholderFill);
      }

      const materialWarningFrame = render.materialWarningFrame;
      if (materialWarningFrame instanceof Konva.Rect) {
        materialWarningFrame.fill(theme.placeholderFill);
        materialWarningFrame.stroke(theme.warning);
      }

      const materialWarningText = render.materialWarningText;
      if (materialWarningText instanceof Konva.Text) {
        materialWarningText.fill(theme.warning);
      }

      const statusFillRect = render.statusFillRect;
      if (statusFillRect instanceof Konva.Rect && !statusFillRect.visible()) {
        statusFillRect.fill(theme.overlayText);
      }

      const statusStrokeRect = render.statusStrokeRect;
      if (statusStrokeRect instanceof Konva.Rect && !statusStrokeRect.visible()) {
        statusStrokeRect.stroke(theme.overlayText);
      }
    }
  }

  return {
    refreshTextNodeFallbacks,
    refreshMissingMaterialWarnings,
    applyThemeToNodeHelperArtifacts,
  };
}
