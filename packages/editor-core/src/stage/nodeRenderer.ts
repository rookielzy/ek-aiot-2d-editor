import { ROTATION_FEEDBACK_LABELS } from "../runtime/rotation";
import { CoverBudgetError, loadLayers, type StageImage } from "./imageCache";
import { bitmapSources } from "../materials/bitmapLayers";
import { RotorFace } from "./createStage/pumpImpeller";
import Konva from "konva";

import type {
  DataBindingItem,
  MaterialRenderType,
  NodeGeometryData,
  NodeInstance,
} from "../types/schema";
import { isSingleLineTextType, isTextNodeType, normalizeTextForNodeType } from "../utils/nodeTypes";

import { formatBindingPreviewText } from "./bindingText";
import { buildRegularPolygonPoints, resolvePipeArrowSize } from "./math";
import type { BindingTextRenderRef, NodeRenderRef, StageUiMessages, StageUiTheme } from "./types";

export function pathLineStyle(
  points: number[],
  geometry: NodeGeometryData,
  { stroke, strokeWidth }: NodeInstance["visual"],
): Konva.ArrowConfig {
  const rounded = geometry.kind === "connection_route" || geometry.cornerRadius === 0;
  return {
    points,
    stroke,
    fill: stroke,
    strokeWidth,
    lineJoin: rounded ? "round" : "miter",
    lineCap: rounded ? "round" : "butt",
    dash: geometry.kind === "pipe_path" && geometry.dashed ? [12, 12] : [],
    pointerAtBeginning: !!geometry.arrowStart,
    pointerAtEnding: !!geometry.arrowEnd,
    ...resolvePipeArrowSize(strokeWidth),
    hitStrokeWidth: Math.max(16, strokeWidth),
  };
}

export interface NodeRendererHandle {
  createNodeRenderForNode: (node: NodeInstance) => NodeRenderRef | null;
  getTextContentFromNode: (node: NodeInstance) => string;
}

export function createNodeRenderer(params: {
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  resolveSrcForNodeType: (nodeType: string) => string | null;
  getCachedImage: (src: string, owner: Konva.Group) => StageImage | undefined;
  loadHtmlImage: (src: string, owner: Konva.Group) => Promise<StageImage>;
  isStageDestroyed: () => boolean;
  requestWorldDraw: () => void;
  defaultPolygonSides: number;
  defaultTextFontSize: number;
  defaultTextFill: string;
  getUiTheme: () => StageUiTheme;
  getUiMessages: () => StageUiMessages;
  pipeFlowOverlayDash: number[];
  pipeFlowOverlayColor: string;
  pipeFlowOverlayOpacity: number;
}): NodeRendererHandle {
  function getMissingMaterialWarningText(nodeType: string): string {
    const uiMessages = params.getUiMessages();
    return `${uiMessages.materialWarning.title}\n${uiMessages.materialWarning.typePrefix}: ${nodeType}`;
  }

  function getTextContentFromNode(node: NodeInstance): string {
    const uiMessages = params.getUiMessages();
    const fallback = isSingleLineTextType(node.type)
      ? uiMessages.textSingleFallback
      : uiMessages.textMultiFallback;
    const text = typeof node.name === "string" ? node.name : fallback;
    if (text.length === 0) return fallback;
    return normalizeTextForNodeType(node.type, text);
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

  function appendBindingTextNodes(params: {
    group: Konva.Group;
    bindings: DataBindingItem[];
  }): BindingTextRenderRef[] {
    const bindingTextRefs: BindingTextRenderRef[] = [];

    for (const binding of params.bindings) {
      const textShape = createBindingTextNode(binding);
      bindingTextRefs.push({ bindingId: binding.id, binding, textShape });
      params.group.add(textShape);
    }

    return bindingTextRefs;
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

    const uiTheme = params.getUiTheme();

    const selectionOutline = new Konva.Rect({
      x: 0,
      y: 0,
      width,
      height,
      fillEnabled: false,
      listening: false,
      visible: false,
      stroke: uiTheme.accent,
      strokeWidth: 1,
      dash: [6, 4],
      strokeScaleEnabled: false,
    });

    const bindingTextRefs = appendBindingTextNodes({
      group,
      bindings: node.businessData.dataBindings,
    });

    const renderType =
      node.type === "connection_route"
        ? "pipe_path"
        : params.resolveRenderTypeForNodeType(node.type);
    if (renderType === null) {
      const warningFrame = new Konva.Rect({
        x: 0,
        y: 0,
        width,
        height,
        fill: uiTheme.placeholderFill,
        stroke: uiTheme.warning,
        strokeWidth: 2,
        dash: [8, 6],
        cornerRadius: 6,
        strokeScaleEnabled: false,
        listening: true,
      });
      const warningText = new Konva.Text({
        x: 8,
        y: 8,
        width: Math.max(width - 16, 1),
        height: Math.max(height - 16, 1),
        text: getMissingMaterialWarningText(node.type),
        fill: uiTheme.warning,
        fontSize: Math.max(12, Math.min(height * 0.18, 18)),
        lineHeight: 1.2,
        wrap: "word",
        listening: false,
      });
      group.add(warningFrame);
      group.add(warningText);
      group.add(selectionOutline);
      return {
        group,
        primaryShape: warningFrame,
        selectionOutline,
        bindingTextRefs,
        materialWarningFrame: warningFrame,
        materialWarningText: warningText,
      };
    }

    if (renderType === "pipe_path") {
      const geometry = node.geometryData;
      if (!geometry || geometry.kind !== node.type) return null;

      const points: number[] = [];
      for (const point of geometry.points) points.push(point.x, point.y);

      const strokeWidth = node.visual.strokeWidth;
      const line = new Konva.Arrow({
        x: 0,
        y: 0,
        ...pathLineStyle(points, geometry, node.visual),
        listening: true,
      });

      group.add(line);
      if (geometry.kind === "connection_route" && !geometry.flowEnabled) {
        group.add(selectionOutline);
        return { group, primaryShape: line, selectionOutline, bindingTextRefs };
      }
      const flowOverlay = new Konva.Line({
        x: 0,
        y: 0,
        points,
        stroke: params.pipeFlowOverlayColor,
        strokeWidth: Math.max(2, strokeWidth - 2),
        dash: params.pipeFlowOverlayDash,
        dashOffset: 0,
        lineJoin: line.lineJoin(),
        lineCap: line.lineCap(),
        visible: false,
        listening: false,
        opacity: params.pipeFlowOverlayOpacity,
      });

      group.add(flowOverlay);
      const flowArrow = new Konva.Arrow({
        points: [],
        name: "pipe-runtime-arrow",
        visible: false,
        listening: false,
        stroke: "#0f172a",
        fill: "#ffffff",
        strokeWidth: 2,
        pointerLength: 11,
        pointerWidth: 13,
      });
      group.add(flowArrow);
      group.add(selectionOutline);
      return {
        group,
        primaryShape: line,
        selectionOutline,
        bindingTextRefs,
        flowOverlay,
        flowArrow,
      };
    }
    if (renderType === "image" || renderType === "svg") {
      const placeholder = new Konva.Rect({
        x: 0,
        y: 0,
        width,
        height,
        fill: uiTheme.placeholderFill,
      });
      const image = new Konva.Image({
        x: 0,
        y: 0,
        width,
        height,
        image: new globalThis.Image(),
        listening: false,
      });
      group.add(image);
      group.add(placeholder);
      group.add(selectionOutline);

      let bitmap: NodeRenderRef["bitmap"];
      let ready = false;
      const empty = image.image();
      let original: StageImage | undefined;
      let state: StageImage | null | undefined;
      let frame: Parameters<NonNullable<NodeRenderRef["setFrame"]>>[0];
      function setStateImage(next?: StageImage | null) {
        state = next;
        const active = state === undefined ? frame : undefined;
        image.crop(active?.crop ?? { x: 0, y: 0, width: 0, height: 0 });
        const current = state === undefined ? (active?.image ?? original) : state;
        image.image(current ?? empty);
        const layered = ready && state === undefined && !frame;
        bitmap?.face.visible(layered);
        image.visible(!layered && state !== null);
        placeholder.fill(layered || current ? "rgba(0,0,0,0)" : uiTheme.placeholderFill);
      }
      function warn(name: string, text: string) {
        if (params.isStageDestroyed() || !image.getParent()) return;

        group.add(
          new Konva.Text({
            name,
            text,
            width: image.width(),
            fontSize: 12,
            fill: uiTheme.warning,
            listening: false,
          }),
        );
        params.requestWorldDraw();
      }
      const src = params.resolveSrcForNodeType(node.type);
      if (renderType === "image" && node.bitmapLayers) {
        const sources = bitmapSources(node.bitmapLayers, src, (type) =>
          params.resolveRenderTypeForNodeType(type) === "image"
            ? params.resolveSrcForNodeType(type)
            : null,
        );
        function warnLayers(error?: Error) {
          const labels = params.getUiMessages().rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
          warn(
            "bitmap-warning",
            error instanceof CoverBudgetError ? labels.coverBudget : labels.bitmapFailed,
          );
        }
        if (!sources) warnLayers();
        else {
          const face = new RotorFace({ listening: false, visible: false });
          group.add(face);
          face.zIndex(image.zIndex() + 1);
          const shapes = node.bitmapLayers.map(
            ({ role, opacity, visible }) =>
              new Konva.Image({
                name: "bitmap-" + role,
                width,
                height,
                image: undefined,
                opacity,
                visible,
              }),
          );
          face.add(...shapes);
          bitmap = { face, rotor: shapes[node.bitmapLayers.findIndex((l) => l.role === "blade")]! };
          image.on("widthChange heightChange", () => {
            for (const shape of shapes) shape.size(image.size());
          });
          function show(images: StageImage[]) {
            if (params.isStageDestroyed() || !face.getParent()) return;
            shapes.forEach((shape, i) => shape.image(images[i]));
            ready = true;
            setStateImage(state);
            params.requestWorldDraw();
          }
          loadLayers(params, group, sources, show, warnLayers);
        }
      }

      if (src) {
        const cached = params.getCachedImage(src, group);
        if (cached) {
          original = cached;
          setStateImage();
        } else {
          void params
            .loadHtmlImage(src, group)
            .then((img) => {
              if (params.isStageDestroyed()) return;
              if (!image.getParent()) return;
              original = img;
              setStateImage(state);
              params.requestWorldDraw();
            })
            .catch((error: unknown) => {
              const labels = params.getUiMessages().rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
              warn(
                "cover-warning",
                error instanceof CoverBudgetError ? labels.coverBudget : labels.coverFailed,
              );
            });
        }
      }

      return {
        group,
        primaryShape: placeholder,
        selectionOutline,
        bindingTextRefs,
        bitmap,
        imageShape: image,
        hasImage: () => image.image() !== empty || !!bitmap?.face.visible(),
        setFrame(next) {
          frame = next;
          setStateImage(state);
        },
        setStateImage,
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
      return { group, primaryShape: rect, selectionOutline, bindingTextRefs };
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
      return { group, primaryShape: circle, selectionOutline, bindingTextRefs };
    }

    if (isTextNodeType(node.type)) {
      const text = createEditableTextNode(node, width, height);
      group.add(text);
      group.add(selectionOutline);
      return { group, primaryShape: text, selectionOutline, bindingTextRefs };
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
      return { group, primaryShape: polygon, selectionOutline, bindingTextRefs };
    }

    return null;
  }

  return { createNodeRenderForNode, getTextContentFromNode };
}
