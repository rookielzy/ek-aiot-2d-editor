import type { ExportPngOptions } from "./createStage/publicTypes";
import Konva from "konva";

import type { NodeRenderRef, StageSize, StageUiMessages } from "./types";
import type { TextEditOverlayHandle } from "./textEditOverlay";
import type { CanvasUnderlayHandle, PreparedUnderlayExport } from "./createStage/underlay";

export interface PngExporterHandle {
  exportPng: (options: ExportPngOptions) => Promise<Blob>;
}

const MAX_EXPORT_CANVAS_SIZE = 16384;

function clampExportPixelRatio(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const ratio = Math.trunc(value);
  if (ratio <= 1) return 1;
  if (ratio === 2) return 2;
  return 3;
}

function validateExportDimensions(
  worldSize: StageSize,
  pixelRatio: number,
  messages: StageUiMessages["exportPng"],
): { exportWidth: number; exportHeight: number } {
  const exportWidth = Math.trunc(worldSize.width);
  const exportHeight = Math.trunc(worldSize.height);

  if (!Number.isFinite(exportWidth) || !Number.isFinite(exportHeight)) {
    throw new Error(messages.invalidCanvasSize);
  }

  if (exportWidth <= 0 || exportHeight <= 0) {
    throw new Error(messages.invalidCanvasSize);
  }

  if (
    exportWidth * pixelRatio > MAX_EXPORT_CANVAS_SIZE ||
    exportHeight * pixelRatio > MAX_EXPORT_CANVAS_SIZE
  ) {
    throw new Error(messages.canvasTooLarge);
  }

  return { exportWidth, exportHeight };
}

function toPngBlob(canvas: HTMLCanvasElement, failedMessage: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.size) resolve(blob);
      else reject(new Error(failedMessage));
    }, "image/png");
  });
}

function unreadableImageError(renders: Map<string, NodeRenderRef>, message: string) {
  // Probe only on failure. Never expose signed image URLs in diagnostics.
  if (!renders.size) return new Error(message);
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d");
  if (ctx)
    for (const [id, render] of renders) {
      for (const shape of render.group.find<Konva.Image>("Image")) {
        const image = shape.image();
        if (!image || !shape.isVisible()) continue;
        try {
          ctx.drawImage(image, 0, 0, 1, 1);
          ctx.getImageData(0, 0, 1, 1);
        } catch {
          return new Error(id + " · " + message);
        }
      }
    }
  return new Error(message);
}

function normalizeExportError(
  error: unknown,
  messages: StageUiMessages["exportPng"],
  renders: Map<string, NodeRenderRef>,
): Error {
  if (error instanceof DOMException && error.name === "SecurityError") {
    return unreadableImageError(renders, messages.corsRequired);
  }

  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes("tainted") || message.includes("security")) {
      return unreadableImageError(renders, messages.corsRequired);
    }

    return error;
  }

  return new Error(messages.unknownDetail);
}

export function createPngExporter(params: {
  stage: Konva.Stage;
  background: Konva.Rect;
  underlayGroup?: Konva.Group;
  setGridViewTransform?: (view: { scale: number; position: { x: number; y: number } }) => void;
  worldGroup: Konva.Group;
  worldBoundsRect: Konva.Rect;
  selectionRect: Konva.Rect;
  verticalGuideLine: Konva.Line;
  horizontalGuideLine: Konva.Line;
  transformer: Konva.Transformer;
  nodeIdToRender: Map<string, NodeRenderRef>;
  getStageSize: () => StageSize;
  setStageSize: (size: StageSize) => void;
  getWorldSize: () => StageSize;
  getSelectedNodeIds: () => string[];
  applySelection: (ids: string[]) => void;
  applyTransformerForSelection: () => void;
  getTransientHiddenNodes?: () => readonly Konva.Node[];
  prepareUnderlayExport?: CanvasUnderlayHandle["prepareExport"];
  getUiMessages: () => StageUiMessages;
  textEditOverlay: TextEditOverlayHandle;
  isStageDestroyed: () => boolean;
}): PngExporterHandle {
  async function exportPng(options: ExportPngOptions): Promise<Blob> {
    const pixelRatio = clampExportPixelRatio(options.pixelRatio);
    let messages = params.getUiMessages().exportPng;

    if (params.isStageDestroyed()) throw new Error(messages.unknownDetail);

    let { exportWidth, exportHeight } = validateExportDimensions(
      params.getWorldSize(),
      pixelRatio,
      messages,
    );

    if (
      options.maxPixels !== undefined &&
      exportWidth * exportHeight * pixelRatio ** 2 > options.maxPixels
    )
      throw new RangeError(messages.canvasTooLarge);
    const preparedResult = params.prepareUnderlayExport?.({
      pixelRatio,
      maxExportCanvasSize: MAX_EXPORT_CANVAS_SIZE,
      signal: options.signal,
    });
    let preparedUnderlay: PreparedUnderlayExport | null;
    if (preparedResult && "then" in preparedResult) {
      preparedUnderlay = await preparedResult;
      messages = params.getUiMessages().exportPng;
      if (params.isStageDestroyed()) {
        preparedUnderlay?.restore();
        throw new Error(messages.unknownDetail);
      }
      try {
        ({ exportWidth, exportHeight } = validateExportDimensions(
          params.getWorldSize(),
          pixelRatio,
          messages,
        ));
      } catch (error) {
        preparedUnderlay?.restore();
        throw error;
      }
    } else {
      preparedUnderlay = preparedResult ?? null;
    }

    const prevAutoDrawEnabled = Konva.autoDrawEnabled;
    const prevStageSize = { ...params.getStageSize() };
    const prevWorldPosition = { ...params.worldGroup.position() };
    const prevWorldScale = { x: params.worldGroup.scaleX(), y: params.worldGroup.scaleY() };
    const prevUnderlayPosition = params.underlayGroup
      ? { ...params.underlayGroup.position() }
      : null;
    const prevUnderlayScale = params.underlayGroup
      ? { x: params.underlayGroup.scaleX(), y: params.underlayGroup.scaleY() }
      : null;
    const prevWorldBoundsVisible = params.worldBoundsRect.visible();
    const prevSelectionRectVisible = params.selectionRect.visible();
    const prevVerticalGuideVisible = params.verticalGuideLine.visible();
    const prevHorizontalGuideVisible = params.horizontalGuideLine.visible();
    const transientNodes = [...(params.getTransientHiddenNodes?.() ?? [])];
    if (options.transparent) transientNodes.push(params.background);
    const prevTransientVisibilities = transientNodes.map((node) => node.visible());
    const prevSelectedNodeIds = [...params.getSelectedNodeIds()];

    // The DOM editor hides the committed text. Capture it without publishing the draft.
    const editingId = params.textEditOverlay.isActive()
      ? params.textEditOverlay.getActiveNodeId()
      : null;
    const editingText = editingId ? params.nodeIdToRender.get(editingId)?.primaryShape : undefined;
    const textVisible = editingText?.visible();
    let canvas: HTMLCanvasElement;

    try {
      options.signal?.throwIfAborted();
      for (const [id, render] of params.nodeIdToRender) {
        if (!render.group.isVisible()) continue;
        const warning =
          render.materialWarningText ??
          render.group.findOne<Konva.Text>(".frame-warning, .bitmap-warning, .cover-warning");
        if (warning || render.hasImage?.() === false)
          throw new Error(
            id + " · " + (warning?.text() ?? params.getUiMessages().materialWarning.title),
          );
      }
      Konva.autoDrawEnabled = false;

      editingText?.visible(true);
      params.worldBoundsRect.visible(false);
      params.selectionRect.visible(false);
      params.verticalGuideLine.visible(false);
      params.horizontalGuideLine.visible(false);
      params.transformer.nodes([]);
      params.transformer.visible(false);
      for (const [, render] of params.nodeIdToRender) render.selectionOutline.visible(false);
      for (const node of transientNodes) node.visible(false);

      params.setStageSize({ width: exportWidth, height: exportHeight });
      params.background.size({ width: exportWidth, height: exportHeight });

      params.worldGroup.position({ x: 0, y: 0 });
      params.worldGroup.scale({ x: 1, y: 1 });
      params.underlayGroup?.position({ x: 0, y: 0 });
      params.underlayGroup?.scale({ x: 1, y: 1 });
      params.setGridViewTransform?.({ scale: 1, position: { x: 0, y: 0 } });
      preparedUnderlay?.mount();

      canvas = params.stage.toCanvas({
        x: 0,
        y: 0,
        width: exportWidth,
        height: exportHeight,
        pixelRatio,
      });
    } catch (error) {
      throw normalizeExportError(error, messages, params.nodeIdToRender);
    } finally {
      Konva.autoDrawEnabled = prevAutoDrawEnabled;

      preparedUnderlay?.restore();

      params.worldGroup.position(prevWorldPosition);
      params.worldGroup.scale(prevWorldScale);
      if (params.underlayGroup && prevUnderlayPosition && prevUnderlayScale) {
        params.underlayGroup.position(prevUnderlayPosition);
        params.underlayGroup.scale(prevUnderlayScale);
      }
      params.setGridViewTransform?.({
        scale: prevWorldScale.x,
        position: prevWorldPosition,
      });

      params.setStageSize(prevStageSize);
      params.background.size(prevStageSize);

      if (textVisible !== undefined) editingText?.visible(textVisible);
      params.worldBoundsRect.visible(prevWorldBoundsVisible);
      params.selectionRect.visible(prevSelectionRectVisible);
      params.verticalGuideLine.visible(prevVerticalGuideVisible);
      params.horizontalGuideLine.visible(prevHorizontalGuideVisible);
      for (const [index, node] of transientNodes.entries()) {
        const visible = prevTransientVisibilities[index];
        if (typeof visible === "boolean") node.visible(visible);
      }
      params.applySelection(prevSelectedNodeIds);
      params.applyTransformerForSelection();

      params.stage.batchDraw();
    }

    try {
      const blob = await toPngBlob(canvas, messages.blobFailed);
      options.signal?.throwIfAborted();
      return blob;
    } catch (error) {
      throw normalizeExportError(error, messages, params.nodeIdToRender);
    }
  }

  return { exportPng };
}
