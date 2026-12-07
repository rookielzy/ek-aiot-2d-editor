import Konva from "konva";

import type { StageUiMessages, StageUiTheme } from "../types";
import type { TextEditOverlayHandle } from "../textEditOverlay";

import { DEFAULT_STAGE_UNDERLAY_UI_MESSAGES } from "./constants";
import type { NodeThemeHandle } from "./nodeTheme";
import type { PipeEditHandle } from "./pipeEdit";

export interface StageUiHandle {
  getUiTheme: () => StageUiTheme;
  getUiMessages: () => StageUiMessages;
  setUiTheme: (theme: StageUiTheme) => void;
  setUiMessages: (messages: StageUiMessages) => void;
  applyUiTheme: () => void;
  attach: (deps: {
    nodeTheme: NodeThemeHandle;
    textEditOverlay: TextEditOverlayHandle;
    worldLayer: Konva.Layer;
    uiLayer: Konva.Layer;
    getPipeEdit: () => PipeEditHandle | null;
    underlay?: { refreshTheme: () => void; refreshMessages: () => void };
  }) => void;
}

export function createStageUi(params: {
  initialTheme: StageUiTheme;
  initialMessages: StageUiMessages;
  worldBoundsRect: Konva.Rect;
  pipeDraftLine: Konva.Line;
  selectionRect: Konva.Rect;
  verticalGuideLine: Konva.Line;
  horizontalGuideLine: Konva.Line;
  transformer: Konva.Transformer;
}): StageUiHandle {
  let stageUiTheme: StageUiTheme = params.initialTheme;
  let stageUiMessages: StageUiMessages = params.initialMessages;

  let deps: {
    nodeTheme: NodeThemeHandle;
    textEditOverlay: TextEditOverlayHandle;
    worldLayer: Konva.Layer;
    uiLayer: Konva.Layer;
    getPipeEdit: () => PipeEditHandle | null;
    underlay?: { refreshTheme: () => void; refreshMessages: () => void };
  } | null = null;

  function getUiTheme(): StageUiTheme {
    return stageUiTheme;
  }

  function getUiMessages(): StageUiMessages {
    return stageUiMessages;
  }

  function applyThemeToStageHelpers(): void {
    params.worldBoundsRect.stroke(stageUiTheme.worldBoundsStroke);
    params.pipeDraftLine.stroke(stageUiTheme.accent);
    params.selectionRect.stroke(stageUiTheme.accent);
    params.selectionRect.fill(stageUiTheme.accentSoftFill);
    params.verticalGuideLine.stroke(stageUiTheme.accent);
    params.horizontalGuideLine.stroke(stageUiTheme.accent);
    params.transformer.borderStroke(stageUiTheme.accent);
    params.transformer.anchorFill(stageUiTheme.overlaySurface);
    params.transformer.anchorStroke(stageUiTheme.accent);
    deps?.getPipeEdit()?.applyHandleTheme();
  }

  function applyUiTheme(): void {
    applyThemeToStageHelpers();
    deps?.nodeTheme.applyThemeToNodeHelperArtifacts();
    deps?.textEditOverlay.refreshTheme();
    deps?.underlay?.refreshTheme();
    deps?.worldLayer.batchDraw();
    deps?.uiLayer.batchDraw();
  }

  function setUiTheme(nextTheme: StageUiTheme): void {
    stageUiTheme = {
      accent: nextTheme.accent,
      accentSoftFill: nextTheme.accentSoftFill,
      borderMuted: nextTheme.borderMuted,
      overlaySurface: nextTheme.overlaySurface,
      overlayText: nextTheme.overlayText,
      placeholderFill: nextTheme.placeholderFill,
      warning: nextTheme.warning,
      worldBoundsStroke: nextTheme.worldBoundsStroke,
    };
    applyUiTheme();
  }

  function setUiMessages(nextMessages: StageUiMessages): void {
    stageUiMessages = {
      textSingleFallback: nextMessages.textSingleFallback,
      textMultiFallback: nextMessages.textMultiFallback,
      materialWarning: {
        title: nextMessages.materialWarning.title,
        typePrefix: nextMessages.materialWarning.typePrefix,
      },
      exportPng: {
        blobFailed: nextMessages.exportPng.blobFailed,
        invalidCanvasSize: nextMessages.exportPng.invalidCanvasSize,
        canvasTooLarge: nextMessages.exportPng.canvasTooLarge,
        corsRequired: nextMessages.exportPng.corsRequired,
        unknownDetail: nextMessages.exportPng.unknownDetail,
      },
      underlay: nextMessages.underlay
        ? { ...nextMessages.underlay }
        : { ...DEFAULT_STAGE_UNDERLAY_UI_MESSAGES },
    };
    deps?.nodeTheme.refreshTextNodeFallbacks();
    deps?.nodeTheme.refreshMissingMaterialWarnings();
    deps?.underlay?.refreshMessages();
  }

  function attach(nextDeps: {
    nodeTheme: NodeThemeHandle;
    textEditOverlay: TextEditOverlayHandle;
    worldLayer: Konva.Layer;
    uiLayer: Konva.Layer;
    getPipeEdit: () => PipeEditHandle | null;
    underlay?: { refreshTheme: () => void; refreshMessages: () => void };
  }): void {
    deps = nextDeps;
    applyUiTheme();
    nextDeps.nodeTheme.refreshTextNodeFallbacks();
    nextDeps.nodeTheme.refreshMissingMaterialWarnings();
    nextDeps.underlay?.refreshMessages();
  }

  return {
    getUiTheme,
    getUiMessages,
    setUiTheme,
    setUiMessages,
    applyUiTheme,
    attach,
  };
}
