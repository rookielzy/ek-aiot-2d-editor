import Konva from "konva";

import type { DataBindingItem, MaterialRenderType, NodeInstance } from "../../types/schema";
import {
  isSingleLineTextType,
  isTextNodeType,
  normalizeTextForNodeType,
} from "../../utils/nodeTypes";

import { buildRegularPolygonPoints } from "./math";
import type { NodeRenderRef } from "./types";

export interface NodeRendererHandle {
  createNodeRenderForNode: (node: NodeInstance) => NodeRenderRef | null;
  getTextContentFromNode: (node: NodeInstance) => string;
}

export function createNodeRenderer(params: {
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  resolveSrcForNodeType: (nodeType: string) => string | null;
  getCachedImage: (src: string) => HTMLImageElement | undefined;
  loadHtmlImage: (src: string) => Promise<HTMLImageElement>;
  isStageDestroyed: () => boolean;
  requestWorldDraw: () => void;
  defaultPolygonSides: number;
  defaultTextFontSize: number;
  defaultTextFill: string;
}): NodeRendererHandle {
  function getTextContentFromNode(node: NodeInstance): string {
    const fallback = isSingleLineTextType(node.type) ? "单行文本" : "多行文本\n双击编辑";
    const text = typeof node.name === "string" ? node.name : fallback;
    if (text.length === 0) return fallback;
    return normalizeTextForNodeType(node.type, text);
  }

  function formatBindingPreviewText(binding: DataBindingItem): string {
    const prefix = binding.format.prefix ?? `${binding.propertyName}: `;
    const unit = binding.format.unit ? ` ${binding.format.unit}` : "";
    const suffix = binding.format.suffix ?? "";
    return `${prefix}--${unit}${suffix}`;
  }

  function createBindingTextNode(binding: DataBindingItem): Konva.Text {
    const relativeVisual = binding.relativeVisual;
    const x = Number.isFinite(relativeVisual.x) ? relativeVisual.x : 0;
    const y = Number.isFinite(relativeVisual.y) ? relativeVisual.y : 0;
    const fontSize = Number.isFinite(relativeVisual.fontSize)
      ? Math.max(8, relativeVisual.fontSize)
      : 12;

    return new Konva.Text({
      x,
      y,
      text: formatBindingPreviewText(binding),
      fontSize,
      fill: relativeVisual.fill || "#0f172a",
      fontFamily: relativeVisual.fontFamily || "Arial",
      align: relativeVisual.align,
      visible: relativeVisual.visible,
      listening: true,
    });
  }

  function createEditableTextNode(node: NodeInstance, width: number, height: number): Konva.Text {
    const text = getTextContentFromNode(node);
    const singleLine = isSingleLineTextType(node.type);
    const fontSize = Math.max(10, Math.min(height * 0.7, params.defaultTextFontSize));

    return new Konva.Text({
      x: 0,
      y: 0,
      width,
      height,
      text,
      fill: node.visual.fill || params.defaultTextFill,
      fontSize,
      lineHeight: 1.2,
      wrap: singleLine ? "none" : "word",
      ellipsis: false,
      align: "left",
      verticalAlign: "top",
      listening: true,
    });
  }

  function createNodeRenderForNode(node: NodeInstance): NodeRenderRef | null {
    const width = node.visual.width;
    const height = node.visual.height;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
      return null;

    const group = new Konva.Group({
      x: node.visual.x,
      y: node.visual.y,
      rotation: node.visual.rotation,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
      opacity: node.visual.opacity,
      visible: node.visual.visible,
    });

    const selectionOutline = new Konva.Rect({
      x: 0,
      y: 0,
      width,
      height,
      fillEnabled: false,
      listening: false,
      visible: false,
      stroke: "#2563eb",
      strokeWidth: 1,
      dash: [6, 4],
      strokeScaleEnabled: false,
    });

    const renderType = params.resolveRenderTypeForNodeType(node.type);
    if (renderType === "image" || renderType === "svg") {
      const placeholder = new Konva.Rect({
        x: 0,
        y: 0,
        width,
        height,
        fill: "#f1f5f9",
      });
      const image = new Konva.Image({
        x: 0,
        y: 0,
        width,
        height,
        image: new Image(),
        listening: false,
      });
      group.add(image);
      group.add(placeholder);
      group.add(selectionOutline);

      const src = params.resolveSrcForNodeType(node.type);
      if (src) {
        const cached = params.getCachedImage(src);
        if (cached) {
          image.image(cached);
          placeholder.fill("rgba(0,0,0,0)");
        } else {
          void params
            .loadHtmlImage(src)
            .then((img) => {
              if (params.isStageDestroyed()) return;
              if (!image.getParent()) return;
              image.image(img);
              if (placeholder.getParent()) placeholder.fill("rgba(0,0,0,0)");
              params.requestWorldDraw();
            })
            .catch(() => {
              if (params.isStageDestroyed()) return;
              if (!image.getParent()) return;
              params.requestWorldDraw();
            });
        }
      }

      for (const binding of node.businessData.dataBindings)
        group.add(createBindingTextNode(binding));
      return {
        group,
        primaryShape: placeholder,
        selectionOutline,
        imageShape: image,
        placeholderShape: placeholder,
      };
    }

    if (node.type === "rect") {
      const rect = new Konva.Rect({
        x: 0,
        y: 0,
        width,
        height,
        fill: node.visual.fill,
        stroke: node.visual.stroke,
        strokeWidth: node.visual.strokeWidth,
        strokeScaleEnabled: false,
      });
      group.add(rect);
      group.add(selectionOutline);
      for (const binding of node.businessData.dataBindings)
        group.add(createBindingTextNode(binding));
      return { group, primaryShape: rect, selectionOutline };
    }

    if (node.type === "circle") {
      const radius = Math.min(width, height) / 2;
      const circle = new Konva.Circle({
        x: width / 2,
        y: height / 2,
        radius,
        fill: node.visual.fill,
        stroke: node.visual.stroke,
        strokeWidth: node.visual.strokeWidth,
        strokeScaleEnabled: false,
      });
      group.add(circle);
      group.add(selectionOutline);
      for (const binding of node.businessData.dataBindings)
        group.add(createBindingTextNode(binding));
      return { group, primaryShape: circle, selectionOutline };
    }

    if (isTextNodeType(node.type)) {
      const text = createEditableTextNode(node, width, height);
      group.add(text);
      group.add(selectionOutline);
      for (const binding of node.businessData.dataBindings)
        group.add(createBindingTextNode(binding));
      return { group, primaryShape: text, selectionOutline };
    }

    if (node.type === "polygon") {
      const polygon = new Konva.Line({
        x: 0,
        y: 0,
        points: buildRegularPolygonPoints(width, height, params.defaultPolygonSides),
        closed: true,
        fill: node.visual.fill,
        stroke: node.visual.stroke,
        strokeWidth: node.visual.strokeWidth,
        strokeScaleEnabled: false,
        lineJoin: "round",
      });
      group.add(polygon);
      group.add(selectionOutline);
      for (const binding of node.businessData.dataBindings)
        group.add(createBindingTextNode(binding));
      return { group, primaryShape: polygon, selectionOutline };
    }

    return null;
  }

  return { createNodeRenderForNode, getTextContentFromNode };
}
