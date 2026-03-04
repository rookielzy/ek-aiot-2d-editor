import Konva from "konva";

import type { MaterialRenderType, NodeInstance } from "../../types/schema";

import { buildRegularPolygonPoints } from "./math";
import type { NodeRenderRef } from "./types";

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
}): void {
  params.transformer.on("transformend", () => {
    const nodes = params.transformer.nodes();
    if (nodes.length !== 1) return;

    const node = nodes[0];
    if (!node) return;
    if (!(node instanceof Konva.Group)) return;

    const id = node.id();
    if (!id) return;

    const render = params.nodeIdToRender.get(id);
    const model = params.nodeIdToNode.get(id);
    if (!render || !model) return;

    const group = render.group;
    const renderType = params.resolveRenderTypeForNodeType(model.type);

    if (renderType === "rect") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Rect)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(params.minNodeSize, shape.width() * Math.abs(scaleX));
      const height = Math.max(params.minNodeSize, shape.height() * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.width(width);
      shape.height(height);
      render.selectionOutline.width(width);
      render.selectionOutline.height(height);

      params.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      params.transformer.forceUpdate();
      params.requestWorldDraw();
      params.requestUiDraw();
      return;
    }

    if (renderType === "circle") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Circle)) return;

      const scale = group.scaleX();
      if (!Number.isFinite(scale)) return;

      const radius = Math.max(params.minNodeSize / 2, shape.radius() * Math.abs(scale));
      const diameter = radius * 2;
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.radius(radius);
      shape.position({ x: diameter / 2, y: diameter / 2 });
      render.selectionOutline.width(diameter);
      render.selectionOutline.height(diameter);

      params.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width: diameter, height: diameter, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      params.transformer.forceUpdate();
      params.requestWorldDraw();
      params.requestUiDraw();
      return;
    }

    if (renderType === "text") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Text)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(params.minNodeSize, model.visual.width * Math.abs(scaleX));
      const height = Math.max(params.minNodeSize, model.visual.height * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.width(width);
      shape.height(height);
      render.selectionOutline.width(width);
      render.selectionOutline.height(height);

      params.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      params.transformer.forceUpdate();
      params.requestWorldDraw();
      params.requestUiDraw();
      return;
    }

    if (renderType === "polygon") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Line)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(params.minNodeSize, model.visual.width * Math.abs(scaleX));
      const height = Math.max(params.minNodeSize, model.visual.height * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.points(buildRegularPolygonPoints(width, height, params.defaultPolygonSides));
      render.selectionOutline.width(width);
      render.selectionOutline.height(height);

      params.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      params.transformer.forceUpdate();
      params.requestWorldDraw();
      params.requestUiDraw();
      return;
    }

    if (renderType === "image" || renderType === "svg") {
      const placeholder = render.placeholderShape;
      const image = render.imageShape;
      if (!placeholder || !image) return;
      if (!(placeholder instanceof Konva.Rect)) return;
      if (!(image instanceof Konva.Image)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(params.minNodeSize, placeholder.width() * Math.abs(scaleX));
      const height = Math.max(params.minNodeSize, placeholder.height() * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      placeholder.width(width);
      placeholder.height(height);
      image.width(width);
      image.height(height);
      render.selectionOutline.width(width);
      render.selectionOutline.height(height);

      params.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      params.transformer.forceUpdate();
      params.requestWorldDraw();
      params.requestUiDraw();
    }
  });
}
