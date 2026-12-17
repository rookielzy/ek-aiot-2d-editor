import Konva from "konva";

import type { StageSize, StageUiTheme } from "../types";
import { createGridShape } from "../grid";

export interface StageSceneHandle {
  stage: Konva.Stage;
  content: HTMLDivElement;
  gridLayer: Konva.Layer;
  worldLayer: Konva.Layer;
  uiLayer: Konva.Layer;
  background: Konva.Rect;
  underlayGroup: Konva.Group;
  grid: ReturnType<typeof createGridShape>;
  worldGroup: Konva.Group;
  worldBoundsRect: Konva.Rect;
  nodesGroup: Konva.Group;
  routeCrossingsGroup: Konva.Group;
  connectionPortOverlaysGroup: Konva.Group;
  bindingOverlaysGroup: Konva.Group;
  agentHighlightsGroup: Konva.Group;
  pipeDraftLine: Konva.Line;
  topologyConnectionDraftLine: Konva.Line;
  selectionRect: Konva.Rect;
  verticalGuideLine: Konva.Line;
  horizontalGuideLine: Konva.Line;
  transformer: Konva.Transformer;
}

export function createStageScene(params: {
  container: HTMLDivElement;
  stageSize: StageSize;
  worldSize: StageSize;
  getStageSize: () => StageSize;
  uiTheme: StageUiTheme;
  minNodeSize: number;
}): StageSceneHandle {
  const stage = new Konva.Stage({
    container: params.container,
    width: params.stageSize.width,
    height: params.stageSize.height,
  });

  const gridLayer = new Konva.Layer({ listening: false });
  const worldLayer = new Konva.Layer();
  const uiLayer = new Konva.Layer();
  stage.add(gridLayer);
  stage.add(worldLayer);
  stage.add(uiLayer);

  const background = new Konva.Rect({
    x: 0,
    y: 0,
    width: params.stageSize.width,
    height: params.stageSize.height,
    fill: "#ffffff",
    listening: false,
  });

  const underlayGroup = new Konva.Group({
    name: "canvas-underlay-world",
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    listening: false,
  });

  const grid = createGridShape(params.getStageSize);
  gridLayer.add(background);
  gridLayer.add(underlayGroup);
  gridLayer.add(grid.shape);

  const worldGroup = new Konva.Group({
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
  });

  const worldBoundsRect = new Konva.Rect({
    x: 0,
    y: 0,
    width: params.worldSize.width,
    height: params.worldSize.height,
    listening: false,
    fillEnabled: false,
    stroke: params.uiTheme.worldBoundsStroke,
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    opacity: 0.9,
  });
  worldGroup.add(worldBoundsRect);

  const nodesGroup = new Konva.Group();
  worldGroup.add(nodesGroup);

  const routeCrossingsGroup = new Konva.Group({ listening: false });
  worldGroup.add(routeCrossingsGroup);

  const connectionPortOverlaysGroup = new Konva.Group({ listening: false });
  worldGroup.add(connectionPortOverlaysGroup);

  const agentHighlightsGroup = new Konva.Group({ listening: false });
  worldGroup.add(agentHighlightsGroup);

  const pipeDraftLine = new Konva.Line({
    x: 0,
    y: 0,
    points: [],
    stroke: params.uiTheme.accent,
    strokeWidth: 2,
    lineJoin: "round",
    lineCap: "round",
    dash: [8, 6],
    opacity: 0.9,
    visible: false,
    listening: false,
  });
  worldGroup.add(pipeDraftLine);

  const topologyConnectionDraftLine = new Konva.Line({
    x: 0,
    y: 0,
    points: [],
    stroke: params.uiTheme.accent,
    strokeWidth: 3,
    lineJoin: "round",
    lineCap: "round",
    dash: [4, 4],
    opacity: 0.9,
    visible: false,
    listening: false,
  });
  worldGroup.add(topologyConnectionDraftLine);

  worldLayer.add(worldGroup);

  const bindingOverlaysGroup = new Konva.Group({ listening: false });
  uiLayer.add(bindingOverlaysGroup);

  const selectionRect = new Konva.Rect({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    listening: false,
    visible: false,
    stroke: params.uiTheme.accent,
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    fill: params.uiTheme.accentSoftFill,
  });
  uiLayer.add(selectionRect);

  const verticalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: params.uiTheme.accent,
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(verticalGuideLine);

  const horizontalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: params.uiTheme.accent,
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(horizontalGuideLine);

  const transformer = new Konva.Transformer({
    rotateEnabled: true,
    resizeEnabled: true,
    flipEnabled: false,
    keepRatio: false,
    borderStroke: params.uiTheme.accent,
    borderStrokeWidth: 1,
    anchorFill: params.uiTheme.overlaySurface,
    anchorStroke: params.uiTheme.accent,
    anchorSize: 10,
    boundBoxFunc: (_oldBox, newBox) => {
      const width = Math.max(params.minNodeSize, newBox.width);
      const height = Math.max(params.minNodeSize, newBox.height);
      return { ...newBox, width, height };
    },
  });
  transformer.visible(false);
  uiLayer.add(transformer);

  grid.setWorldSize(params.worldSize);
  grid.setViewTransform({ scale: worldGroup.scaleX(), position: worldGroup.position() });

  return {
    stage,
    content: stage.getContent(),
    gridLayer,
    worldLayer,
    uiLayer,
    background,
    underlayGroup,
    grid,
    worldGroup,
    worldBoundsRect,
    nodesGroup,
    routeCrossingsGroup,
    connectionPortOverlaysGroup,
    agentHighlightsGroup,
    bindingOverlaysGroup,
    pipeDraftLine,
    topologyConnectionDraftLine,
    selectionRect,
    verticalGuideLine,
    horizontalGuideLine,
    transformer,
  };
}
