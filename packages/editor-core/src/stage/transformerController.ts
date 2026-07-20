import Konva from "konva";

import type { MaterialRenderType, NodeInstance } from "../types/schema";

import { buildRegularPolygonPoints } from "./math";
import type { NodeRenderRef } from "./types";

type TransformableRenderType = Exclude<MaterialRenderType, "pipe_path">;
type VisualPatch = Pick<
  NodeInstance["visual"],
  "x" | "y" | "width" | "height" | "rotation" | "scaleX" | "scaleY"
>;

type ShapeBaseline =
  | { kind: "rect"; width: number; height: number }
  | { kind: "circle"; radius: number }
  | { kind: "text" | "polygon" }
  | {
      kind: "image";
      placeholderWidth: number;
      placeholderHeight: number;
    };

interface TransformerSession {
  targetId: string;
  nodeType: string;
  renderType: TransformableRenderType;
  render: NodeRenderRef;
  baseline: VisualPatch;
  shapeBaseline: ShapeBaseline;
}

export interface TransformerControllerHandle {
  getActiveTargetIds: () => readonly string[];
  restore: () => void;
  discard: () => void;
  destroy: () => void;
}

interface NormalizedProjection {
  patch: VisualPatch;
  apply: () => void;
}

function isFiniteVisualPatch(patch: VisualPatch): boolean {
  return (
    Number.isFinite(patch.x) &&
    Number.isFinite(patch.y) &&
    Number.isFinite(patch.width) &&
    Number.isFinite(patch.height) &&
    Number.isFinite(patch.rotation) &&
    Number.isFinite(patch.scaleX) &&
    Number.isFinite(patch.scaleY)
  );
}

function hasVisualChange(baseline: VisualPatch, patch: VisualPatch): boolean {
  return (
    baseline.x !== patch.x ||
    baseline.y !== patch.y ||
    baseline.width !== patch.width ||
    baseline.height !== patch.height ||
    baseline.rotation !== patch.rotation ||
    baseline.scaleX !== patch.scaleX ||
    baseline.scaleY !== patch.scaleY
  );
}

function captureShapeBaseline(
  render: NodeRenderRef,
  renderType: TransformableRenderType,
): ShapeBaseline | null {
  if (renderType === "rect") {
    if (!(render.primaryShape instanceof Konva.Rect)) return null;
    return {
      kind: "rect",
      width: render.primaryShape.width(),
      height: render.primaryShape.height(),
    };
  }

  if (renderType === "circle") {
    if (!(render.primaryShape instanceof Konva.Circle)) return null;
    return {
      kind: "circle",
      radius: render.primaryShape.radius(),
    };
  }

  if (renderType === "text") {
    if (!(render.primaryShape instanceof Konva.Text)) return null;
    return { kind: "text" };
  }

  if (renderType === "polygon") {
    if (!(render.primaryShape instanceof Konva.Line)) return null;
    return { kind: "polygon" };
  }

  const placeholder = render.placeholderShape;
  const image = render.imageShape;
  if (!placeholder || !image) return null;
  if (!(placeholder instanceof Konva.Rect)) return null;
  if (!(image instanceof Konva.Image)) return null;
  return {
    kind: "image",
    placeholderWidth: placeholder.width(),
    placeholderHeight: placeholder.height(),
  };
}

function restoreSessionRender(session: TransformerSession, defaultPolygonSides: number): void {
  const { baseline, render, shapeBaseline } = session;
  render.group.position({ x: baseline.x, y: baseline.y });
  render.group.rotation(baseline.rotation);
  render.group.scale({ x: baseline.scaleX, y: baseline.scaleY });
  render.selectionOutline.size({
    width: baseline.width,
    height: baseline.height,
  });

  if (shapeBaseline.kind === "rect" && render.primaryShape instanceof Konva.Rect) {
    render.primaryShape.size({ width: baseline.width, height: baseline.height });
    return;
  }

  if (shapeBaseline.kind === "circle" && render.primaryShape instanceof Konva.Circle) {
    render.primaryShape.radius(Math.min(baseline.width, baseline.height) / 2);
    render.primaryShape.position({ x: baseline.width / 2, y: baseline.height / 2 });
    return;
  }

  if (shapeBaseline.kind === "text" && render.primaryShape instanceof Konva.Text) {
    render.primaryShape.size({ width: baseline.width, height: baseline.height });
    return;
  }

  if (shapeBaseline.kind === "polygon" && render.primaryShape instanceof Konva.Line) {
    render.primaryShape.points(
      buildRegularPolygonPoints(baseline.width, baseline.height, defaultPolygonSides),
    );
    return;
  }

  if (shapeBaseline.kind !== "image") return;
  const placeholder = render.placeholderShape;
  const image = render.imageShape;
  if (!(placeholder instanceof Konva.Rect) || !(image instanceof Konva.Image)) return;
  placeholder.size({
    width: baseline.width,
    height: baseline.height,
  });
  image.size({ width: baseline.width, height: baseline.height });
}

function createNormalizedProjection(params: {
  session: TransformerSession;
  minNodeSize: number;
  defaultPolygonSides: number;
}): NormalizedProjection | null {
  const { baseline, render, renderType, shapeBaseline } = params.session;
  const group = render.group;
  const scaleX = group.scaleX();
  const scaleY = group.scaleY();
  const x = group.x();
  const y = group.y();
  const rotation = group.rotation();
  if (![scaleX, scaleY, x, y, rotation].every(Number.isFinite)) return null;

  let width: number;
  let height: number;
  let applyShape: () => void;

  if (renderType === "rect" && shapeBaseline.kind === "rect") {
    if (!(render.primaryShape instanceof Konva.Rect)) return null;
    width = Math.max(params.minNodeSize, shapeBaseline.width * Math.abs(scaleX));
    height = Math.max(params.minNodeSize, shapeBaseline.height * Math.abs(scaleY));
    applyShape = () => render.primaryShape.size({ width, height });
  } else if (renderType === "circle" && shapeBaseline.kind === "circle") {
    if (!(render.primaryShape instanceof Konva.Circle)) return null;
    const radius = Math.max(params.minNodeSize / 2, shapeBaseline.radius * Math.abs(scaleX));
    width = radius * 2;
    height = width;
    applyShape = () => {
      if (!(render.primaryShape instanceof Konva.Circle)) return;
      render.primaryShape.radius(radius);
      render.primaryShape.position({ x: width / 2, y: height / 2 });
    };
  } else if (renderType === "text" && shapeBaseline.kind === "text") {
    if (!(render.primaryShape instanceof Konva.Text)) return null;
    width = Math.max(params.minNodeSize, baseline.width * Math.abs(scaleX));
    height = Math.max(params.minNodeSize, baseline.height * Math.abs(scaleY));
    applyShape = () => render.primaryShape.size({ width, height });
  } else if (renderType === "polygon" && shapeBaseline.kind === "polygon") {
    if (!(render.primaryShape instanceof Konva.Line)) return null;
    width = Math.max(params.minNodeSize, baseline.width * Math.abs(scaleX));
    height = Math.max(params.minNodeSize, baseline.height * Math.abs(scaleY));
    applyShape = () => {
      if (!(render.primaryShape instanceof Konva.Line)) return;
      render.primaryShape.points(
        buildRegularPolygonPoints(width, height, params.defaultPolygonSides),
      );
    };
  } else if ((renderType === "image" || renderType === "svg") && shapeBaseline.kind === "image") {
    const placeholder = render.placeholderShape;
    const image = render.imageShape;
    if (!(placeholder instanceof Konva.Rect) || !(image instanceof Konva.Image)) return null;
    width = Math.max(params.minNodeSize, shapeBaseline.placeholderWidth * Math.abs(scaleX));
    height = Math.max(params.minNodeSize, shapeBaseline.placeholderHeight * Math.abs(scaleY));
    applyShape = () => {
      placeholder.size({ width, height });
      image.size({ width, height });
    };
  } else {
    return null;
  }

  const patch: VisualPatch = { x, y, width, height, rotation, scaleX: 1, scaleY: 1 };
  if (!isFiniteVisualPatch(patch)) return null;

  return {
    patch,
    apply: () => {
      group.position({ x, y });
      group.rotation(rotation);
      group.scale({ x: 1, y: 1 });
      applyShape();
      render.selectionOutline.size({ width, height });
    },
  };
}

export function attachTransformerHandlers(params: {
  transformer: Konva.Transformer;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  minNodeSize: number;
  defaultPolygonSides: number;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;
  requestWorldDraw: () => void;
  requestUiDraw: () => void;
}): TransformerControllerHandle {
  let session: TransformerSession | null = null;
  let destroyed = false;

  function getActiveTargetIds(): readonly string[] {
    return session ? [session.targetId] : [];
  }

  function finishRenderUpdate(): void {
    params.transformer.forceUpdate();
    params.requestWorldDraw();
    params.requestUiDraw();
  }

  function restoreClosedSession(closedSession: TransformerSession): void {
    restoreSessionRender(closedSession, params.defaultPolygonSides);
    finishRenderUpdate();
  }

  function takeSession(): TransformerSession | null {
    const activeSession = session;
    session = null;
    return activeSession;
  }

  function restore(): void {
    const activeSession = takeSession();
    if (!activeSession) return;
    params.transformer.stopTransform();
    restoreClosedSession(activeSession);
  }

  function discard(): void {
    const activeSession = takeSession();
    if (!activeSession) return;
    params.transformer.stopTransform();
  }

  function onTransformStart(): void {
    if (destroyed || session) return;
    const nodes = params.transformer.nodes();
    if (nodes.length !== 1) return;

    const target = nodes[0];
    if (!(target instanceof Konva.Group)) return;
    const targetId = target.id();
    if (!targetId) return;

    const render = params.nodeIdToRender.get(targetId);
    const model = params.nodeIdToNode.get(targetId);
    if (!render || !model || render.group !== target) return;

    const resolvedRenderType = params.resolveRenderTypeForNodeType(model.type);
    if (!resolvedRenderType || resolvedRenderType === "pipe_path") return;
    const shapeBaseline = captureShapeBaseline(render, resolvedRenderType);
    if (!shapeBaseline) return;

    const baseline: VisualPatch = {
      x: model.visual.x,
      y: model.visual.y,
      width: model.visual.width,
      height: model.visual.height,
      rotation: model.visual.rotation,
      scaleX: model.visual.scaleX,
      scaleY: model.visual.scaleY,
    };
    if (!isFiniteVisualPatch(baseline)) return;

    session = {
      targetId,
      nodeType: model.type,
      renderType: resolvedRenderType,
      render,
      baseline,
      shapeBaseline,
    };
  }

  function onTransformEnd(): void {
    const activeSession = takeSession();
    if (!activeSession) return;

    const attachedNodes = params.transformer.nodes();
    const currentRender = params.nodeIdToRender.get(activeSession.targetId);
    const currentModel = params.nodeIdToNode.get(activeSession.targetId);
    const currentRenderType = currentModel
      ? params.resolveRenderTypeForNodeType(currentModel.type)
      : null;
    const targetIsCurrent =
      attachedNodes.length === 1 &&
      attachedNodes[0] === activeSession.render.group &&
      currentRender === activeSession.render &&
      currentModel?.type === activeSession.nodeType &&
      currentRenderType === activeSession.renderType;

    const projection = targetIsCurrent
      ? createNormalizedProjection({
          session: activeSession,
          minNodeSize: params.minNodeSize,
          defaultPolygonSides: params.defaultPolygonSides,
        })
      : null;

    if (
      !projection ||
      !params.onNodesVisualPatch ||
      !hasVisualChange(activeSession.baseline, projection.patch)
    ) {
      restoreClosedSession(activeSession);
      return;
    }

    projection.apply();
    finishRenderUpdate();
    params.onNodesVisualPatch([{ id: activeSession.targetId, patch: projection.patch }]);
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;

    const activeSession = takeSession();
    if (activeSession) {
      params.transformer.stopTransform();
      restoreClosedSession(activeSession);
    }

    params.transformer.off("transformstart", onTransformStart);
    params.transformer.off("transformend", onTransformEnd);
  }

  params.transformer.on("transformstart", onTransformStart);
  params.transformer.on("transformend", onTransformEnd);

  return { getActiveTargetIds, restore, discard, destroy };
}
