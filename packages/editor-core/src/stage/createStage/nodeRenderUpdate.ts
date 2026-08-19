import Konva from "konva";

import type { MaterialRenderType, NodeInstance } from "../../types/schema";

import { buildRegularPolygonPoints, resolvePipeArrowSize } from "../math";
import type { NodeRenderRef, StageUiMessages, StageUiTheme } from "../types";

export interface NodeRenderUpdateHandle {
  updateGroupVisual: (render: NodeRenderRef, node: NodeInstance) => void;
  updateSelectionOutline: (render: NodeRenderRef, node: NodeInstance) => void;
  updatePrimaryShape: (render: NodeRenderRef, node: NodeInstance) => boolean;
  updateBindingTextRefs: (render: NodeRenderRef, node: NodeInstance) => boolean;
  shouldRecreateNodeRender: (prev: NodeInstance, next: NodeInstance) => boolean;
}

export function createNodeRenderUpdate(params: {
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  getTextContentFromNode: (node: NodeInstance) => string;
  getActiveTextEditNodeId: () => string | null;
  getUiTheme: () => StageUiTheme;
  getUiMessages: () => StageUiMessages;
  defaultPolygonSides: number;
  defaultTextFontSize: number;
  defaultTextFill: string;
  pipeFlowOverlayDash: number[];
  pipeFlowOverlayColor: string;
  pipeFlowOverlayOpacity: number;
}): NodeRenderUpdateHandle {
  function updateSelectionOutline(render: NodeRenderRef, node: NodeInstance): void {
    render.selectionOutline.size({
      width: node.visual.width,
      height: node.visual.height,
    });
  }

  function updateGroupVisual(render: NodeRenderRef, node: NodeInstance): void {
    render.group.position({ x: node.visual.x, y: node.visual.y });
    render.group.rotation(node.visual.rotation);
    render.group.scale({ x: node.visual.scaleX, y: node.visual.scaleY });
    render.group.opacity(node.visual.opacity);
    render.group.visible(node.visual.visible);
  }

  function updateRectNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Rect)) return false;

    render.primaryShape.width(node.visual.width);
    render.primaryShape.height(node.visual.height);
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateCircleNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Circle)) return false;

    const radius = Math.min(node.visual.width, node.visual.height) / 2;
    render.primaryShape.radius(radius);
    render.primaryShape.position({
      x: node.visual.width / 2,
      y: node.visual.height / 2,
    });
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateTextNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Text)) return false;

    render.primaryShape.width(node.visual.width);
    render.primaryShape.height(node.visual.height);
    render.primaryShape.fill(node.visual.fill || params.defaultTextFill);
    render.primaryShape.fontSize(
      Math.max(10, Math.min(node.visual.height * 0.7, params.defaultTextFontSize)),
    );

    if (params.getActiveTextEditNodeId() !== node.id) {
      render.primaryShape.text(params.getTextContentFromNode(node));
    }

    return true;
  }

  function updatePolygonNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Line)) return false;

    render.primaryShape.points(
      buildRegularPolygonPoints(node.visual.width, node.visual.height, params.defaultPolygonSides),
    );
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateImageNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    const placeholder = render.placeholderShape;
    const image = render.imageShape;
    if (!placeholder || !image) return false;
    if (!(placeholder instanceof Konva.Rect)) return false;
    if (!(image instanceof Konva.Image)) return false;

    placeholder.width(node.visual.width);
    placeholder.height(node.visual.height);
    image.width(node.visual.width);
    image.height(node.visual.height);

    const statusFillRect = render.statusFillRect;
    if (statusFillRect instanceof Konva.Rect) {
      statusFillRect.width(node.visual.width);
      statusFillRect.height(node.visual.height);
    }

    const statusStrokeRect = render.statusStrokeRect;
    if (statusStrokeRect instanceof Konva.Rect) {
      statusStrokeRect.width(node.visual.width);
      statusStrokeRect.height(node.visual.height);
    }
    return true;
  }

  function updateMissingMaterialNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    const frame = render.materialWarningFrame;
    const text = render.materialWarningText;
    if (!(frame instanceof Konva.Rect)) return false;
    if (!(text instanceof Konva.Text)) return false;

    const theme = params.getUiTheme();
    const messages = params.getUiMessages();

    frame.width(node.visual.width);
    frame.height(node.visual.height);
    frame.fill(theme.placeholderFill);
    frame.stroke(theme.warning);

    text.width(Math.max(node.visual.width - 16, 1));
    text.height(Math.max(node.visual.height - 16, 1));
    text.fill(theme.warning);
    text.fontSize(Math.max(12, Math.min(node.visual.height * 0.18, 18)));
    text.text(
      `${messages.materialWarning.title}\n${messages.materialWarning.typePrefix}: ${node.type}`,
    );
    return true;
  }

  function updatePipeNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Arrow)) return false;

    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return false;

    const points: number[] = [];
    for (const point of geometry.points) points.push(point.x, point.y);

    const rounded = geometry.cornerRadius === 0;
    const strokeWidth = node.visual.strokeWidth;
    const arrowSize = resolvePipeArrowSize(strokeWidth);
    render.primaryShape.points(points);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.fill(node.visual.stroke);
    render.primaryShape.strokeWidth(strokeWidth);
    render.primaryShape.dash(geometry.dashed ? [12, 12] : []);
    render.primaryShape.lineJoin(rounded ? "round" : "miter");
    render.primaryShape.lineCap(rounded ? "round" : "butt");
    render.primaryShape.pointerAtBeginning(geometry.arrowStart);
    render.primaryShape.pointerAtEnding(geometry.arrowEnd);
    render.primaryShape.pointerLength(arrowSize.pointerLength);
    render.primaryShape.pointerWidth(arrowSize.pointerWidth);
    render.primaryShape.hitStrokeWidth(Math.max(16, strokeWidth));

    const flowOverlay = render.flowOverlay;
    if (flowOverlay instanceof Konva.Line) {
      flowOverlay.points(points);
      flowOverlay.stroke(params.pipeFlowOverlayColor);
      flowOverlay.opacity(params.pipeFlowOverlayOpacity);
      flowOverlay.strokeWidth(Math.max(2, strokeWidth - 2));
      flowOverlay.dash(params.pipeFlowOverlayDash);
      flowOverlay.lineJoin(rounded ? "round" : "miter");
      flowOverlay.lineCap(rounded ? "round" : "butt");
    }
    return true;
  }

  function updateConnectionRouteRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Line)) return false;
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "connection_route") return false;
    render.primaryShape.points(geometry.points.flatMap((point) => [point.x, point.y]));
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    render.primaryShape.hitStrokeWidth(Math.max(16, node.visual.strokeWidth));
    return true;
  }

  function updatePrimaryShape(render: NodeRenderRef, node: NodeInstance): boolean {
    if (node.type === "connection_route") return updateConnectionRouteRender(render, node);
    const renderType = params.resolveRenderTypeForNodeType(node.type);
    if (renderType === null) return updateMissingMaterialNodeRender(render, node);
    if (renderType === "rect") return updateRectNodeRender(render, node);
    if (renderType === "circle") return updateCircleNodeRender(render, node);
    if (renderType === "text") return updateTextNodeRender(render, node);
    if (renderType === "polygon") return updatePolygonNodeRender(render, node);
    if (renderType === "image" || renderType === "svg") return updateImageNodeRender(render, node);
    if (renderType === "pipe_path") return updatePipeNodeRender(render, node);
    return false;
  }

  function updateBindingTextRefs(render: NodeRenderRef, node: NodeInstance): boolean {
    if (render.bindingTextRefs.length !== node.businessData.dataBindings.length) return false;

    const bindingById = new Map(
      node.businessData.dataBindings.map((binding) => [binding.id, binding]),
    );
    if (bindingById.size !== render.bindingTextRefs.length) return false;

    for (const bindingRef of render.bindingTextRefs) {
      const binding = bindingById.get(bindingRef.bindingId);
      if (!binding) return false;

      bindingRef.binding = binding;
      bindingRef.textShape.position({
        x: Number.isFinite(binding.relativeVisual.x) ? binding.relativeVisual.x : 0,
        y: Number.isFinite(binding.relativeVisual.y) ? binding.relativeVisual.y : 0,
      });
      bindingRef.textShape.fontSize(
        Number.isFinite(binding.relativeVisual.fontSize)
          ? Math.max(8, binding.relativeVisual.fontSize)
          : 12,
      );
      bindingRef.textShape.fill(binding.relativeVisual.fill || params.defaultTextFill);
      bindingRef.textShape.fontFamily(binding.relativeVisual.fontFamily || "Arial");
      bindingRef.textShape.align(binding.relativeVisual.align);
      bindingRef.textShape.visible(binding.relativeVisual.visible);
    }

    return true;
  }

  function shouldRecreateNodeRender(prev: NodeInstance, next: NodeInstance): boolean {
    if (prev.type !== next.type) return true;

    if (prev.type === "connection_route") {
      return (
        prev.geometryData?.kind !== "connection_route" ||
        next.geometryData?.kind !== "connection_route"
      );
    }

    const prevRenderType = params.resolveRenderTypeForNodeType(prev.type);
    const nextRenderType = params.resolveRenderTypeForNodeType(next.type);
    if (prevRenderType !== nextRenderType) return true;

    const prevBindings = prev.businessData.dataBindings;
    const nextBindings = next.businessData.dataBindings;
    if (prevBindings.length !== nextBindings.length) return true;

    for (const [index, prevBinding] of prevBindings.entries()) {
      const nextBinding = nextBindings[index];
      if (!nextBinding || prevBinding.id !== nextBinding.id) return true;
    }

    return false;
  }

  return {
    updateGroupVisual,
    updateSelectionOutline,
    updatePrimaryShape,
    updateBindingTextRefs,
    shouldRecreateNodeRender,
  };
}
